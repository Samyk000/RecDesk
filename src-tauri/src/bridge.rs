use std::io::Read;
use std::sync::atomic::Ordering;

use serde_json::json;
use tauri::{AppHandle, Manager};
use tiny_http::{Header, Method, Response, Server, StatusCode};

use crate::commands::jobdiva::{
    lookup_job_by_job_id_in, sync_jobdiva_snapshot_inner, JobDivaPageSnapshot,
};
use crate::AppState;

const MAX_BODY_BYTES: usize = 512 * 1024;

pub fn is_allowed_origin(origin: Option<&str>) -> bool {
    match origin {
        None | Some("") => true,
        Some(o) => {
            let lower = o.to_lowercase();
            lower.starts_with("chrome-extension://")
                || lower.starts_with("edge-extension://")
                || lower.starts_with("extension://")
                || lower.starts_with("moz-extension://")
                || lower.starts_with("http://127.0.0.1")
                || lower.starts_with("http://localhost")
        }
    }
}

pub fn validate_bridge_token(expected: &str, provided: Option<&str>) -> bool {
    let Some(p) = provided else {
        return false;
    };
    let a = expected.as_bytes();
    let b = p.trim().as_bytes();
    if a.is_empty() || a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn json_response(status: u16, body: serde_json::Value, origin: Option<&str>) -> Response<std::io::Cursor<Vec<u8>>> {
    let bytes = body.to_string().into_bytes();
    let mut resp = Response::from_data(bytes).with_status_code(StatusCode(status));
    if let Ok(h) = Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..]) {
        resp.add_header(h);
    }
    add_cors_headers(&mut resp, origin);
    resp
}

fn add_cors_headers<R: Read>(resp: &mut Response<R>, origin: Option<&str>) {
    if let Some(o) = origin.filter(|v| !v.is_empty() && is_allowed_origin(Some(v))) {
        if let Ok(h) = Header::from_bytes(&b"Access-Control-Allow-Origin"[..], o.as_bytes()) {
            resp.add_header(h);
        }
    }
    if let Ok(h) = Header::from_bytes(&b"Vary"[..], &b"Origin"[..]) {
        resp.add_header(h);
    }
    if let Ok(h) = Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..]) {
        resp.add_header(h);
    }
    if let Ok(h) = Header::from_bytes(
        &b"Access-Control-Allow-Headers"[..],
        &b"Content-Type, X-RecDesk-Token"[..],
    ) {
        resp.add_header(h);
    }
    if let Ok(h) = Header::from_bytes(&b"Access-Control-Allow-Private-Network"[..], &b"true"[..]) {
        resp.add_header(h);
    }
}

fn percent_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(b) = u8::from_str_radix(hex, 16) {
                    out.push(b);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn find_header<'a>(req: &'a tiny_http::Request, name: &str) -> Option<&'a str> {
    req.headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|h| h.value.as_str())
}

fn handle_request(app: &AppHandle, mut req: tiny_http::Request) {
    let origin = find_header(&req, "Origin").map(|s| s.to_string());

    if !is_allowed_origin(origin.as_deref()) {
        let _ = req.respond(json_response(
            403,
            json!({ "error": "Origin not allowed" }),
            None,
        ));
        return;
    }

    if *req.method() == Method::Options {
        let mut resp = Response::empty(StatusCode(204));
        add_cors_headers(&mut resp, origin.as_deref());
        let _ = req.respond(resp);
        return;
    }

    let state = app.state::<AppState>();
    let cfg_snapshot = match state.ai_config.lock() {
        Ok(g) => g.clone(),
        Err(e) => {
            let _ = req.respond(json_response(
                500,
                json!({ "error": format!("Config lock error: {e}") }),
                origin.as_deref(),
            ));
            return;
        }
    };

    let provided_token = find_header(&req, "X-RecDesk-Token").map(|s| s.to_string());
    if !validate_bridge_token(&cfg_snapshot.bridge_token, provided_token.as_deref()) {
        let _ = req.respond(json_response(
            401,
            json!({ "error": "Invalid RecDesk Bridge Token. Copy it from Settings → AI & JobDiva Bridge." }),
            origin.as_deref(),
        ));
        return;
    }

    let raw_url = req.url().to_string();
    let (url_path, query_str) = match raw_url.split_once('?') {
        Some((p, q)) => (p.to_string(), Some(q.to_string())),
        None => (raw_url, None),
    };

    if *req.method() == Method::Get && url_path == "/jobdiva/lookup" {
        let mut job_id_param = String::new();
        if let Some(q) = query_str {
            for pair in q.split('&') {
                if let Some((k, v)) = pair.split_once('=') {
                    if k == "job_id" {
                        job_id_param = percent_decode(v);
                        break;
                    }
                }
            }
        }
        let result = match state.db.lock() {
            Ok(conn) => lookup_job_by_job_id_in(&conn, &job_id_param),
            Err(e) => Err(crate::error::AppError::Msg(e.to_string())),
        };
        match result {
            Ok(res) => {
                let val = serde_json::to_value(res).unwrap_or_else(|_| json!({ "exists": false }));
                let _ = req.respond(json_response(200, val, origin.as_deref()));
            }
            Err(e) => {
                let _ = req.respond(json_response(500, json!({ "error": e.to_string() }), origin.as_deref()));
            }
        }
        return;
    }

    if *req.method() == Method::Get && url_path == "/health" {
        let active_port = state.bridge_port.load(Ordering::SeqCst);
        let _ = req.respond(json_response(
            200,
            json!({
                "ok": true,
                "app": "RecDesk",
                "port": active_port
            }),
            origin.as_deref(),
        ));
        return;
    }

    if *req.method() == Method::Post && url_path == "/jobdiva/sync" {
        if let Some(len) = req.body_length() {
            if len > MAX_BODY_BYTES {
                let _ = req.respond(json_response(
                    413,
                    json!({ "error": "Payload exceeds 512 KB limit" }),
                    origin.as_deref(),
                ));
                return;
            }
        }

        let mut buf = Vec::new();
        if let Err(e) = req
            .as_reader()
            .take((MAX_BODY_BYTES + 1) as u64)
            .read_to_end(&mut buf)
        {
            let _ = req.respond(json_response(
                400,
                json!({ "error": format!("Failed to read request body: {e}") }),
                origin.as_deref(),
            ));
            return;
        }
        if buf.len() > MAX_BODY_BYTES {
            let _ = req.respond(json_response(
                413,
                json!({ "error": "Payload exceeds 512 KB limit" }),
                origin.as_deref(),
            ));
            return;
        }

        let snapshot: JobDivaPageSnapshot = match serde_json::from_slice(&buf) {
            Ok(s) => s,
            Err(e) => {
                let _ = req.respond(json_response(
                    400,
                    json!({ "error": format!("Invalid JSON payload: {e}") }),
                    origin.as_deref(),
                ));
                return;
            }
        };

        match tauri::async_runtime::block_on(sync_jobdiva_snapshot_inner(app, &state, snapshot)) {
            Ok(res) => {
                let val = serde_json::to_value(res).unwrap_or_else(|_| json!({ "ok": true }));
                let _ = req.respond(json_response(200, val, origin.as_deref()));
            }
            Err(e) => {
                let _ = req.respond(json_response(
                    422,
                    json!({ "error": e.to_string() }),
                    origin.as_deref(),
                ));
            }
        }
        return;
    }

    let _ = req.respond(json_response(
        404,
        json!({ "error": "Endpoint not found" }),
        origin.as_deref(),
    ));
}

pub fn start_loopback_bridge(app: AppHandle, preferred_port: u16) {
    std::thread::spawn(move || {
        let start = if preferred_port == 0 { 47831 } else { preferred_port };
        let mut bound: Option<(Server, u16)> = None;
        for port in start..=start.saturating_add(9) {
            let addr = format!("127.0.0.1:{port}");
            if let Ok(server) = Server::http(&addr) {
                bound = Some((server, port));
                break;
            }
        }
        let Some((server, actual_port)) = bound else {
            eprintln!("recdesk: failed to bind local JobDiva bridge on 127.0.0.1:{start}..+9");
            return;
        };

        let state = app.state::<AppState>();
        state.bridge_port.store(actual_port, Ordering::SeqCst);
        if let Ok(mut cfg) = state.ai_config.lock() {
            if cfg.bridge_port != actual_port {
                cfg.bridge_port = actual_port;
                let _ = crate::ai_config::save_config(&state.ai_config_path, &cfg);
            }
        }

        for req in server.incoming_requests() {
            let app_clone = app.clone();
            std::thread::spawn(move || handle_request(&app_clone, req));
        }
    });
}
