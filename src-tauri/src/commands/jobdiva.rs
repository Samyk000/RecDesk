use std::path::PathBuf;
use std::process::Command;
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

use crate::commands::client::create_client_in;
use crate::commands::job::{create_job_in, get_job_in, update_job_in, JOB_SELECT};
use crate::error::{AppError, AppResult};
use crate::models::{ClientInput, JobInput, JobWithStats};
use crate::rows::row_to_job_with_stats;
use crate::AppState;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrowserOption {
    pub id: String,
    pub name: String,
}

fn known_browser_specs() -> Vec<(&'static str, &'static str, Vec<PathBuf>)> {
    let mut specs = Vec::new();
    let pf = std::env::var_os("PROGRAMFILES").map(PathBuf::from);
    let pf86 = std::env::var_os("PROGRAMFILES(X86)").map(PathBuf::from);
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);

    let collect = |roots: &[&Option<PathBuf>], rels: &[&str]| -> Vec<PathBuf> {
        let mut out = Vec::new();
        for root in roots.iter().copied().flatten() {
            for rel in rels {
                out.push(root.join(rel));
            }
        }
        out
    };

    specs.push((
        "chrome",
        "Google Chrome",
        collect(&[&pf, &pf86, &local], &[r"Google\Chrome\Application\chrome.exe"]),
    ));
    specs.push((
        "edge",
        "Microsoft Edge",
        collect(&[&pf86, &pf, &local], &[r"Microsoft\Edge\Application\msedge.exe"]),
    ));
    specs.push((
        "brave",
        "Brave Browser",
        collect(&[&pf, &pf86, &local], &[r"BraveSoftware\Brave-Browser\Application\brave.exe"]),
    ));
    specs.push((
        "comet",
        "Comet Browser",
        collect(&[&local, &pf], &[r"Perplexity\Comet\Application\comet.exe"]),
    ));
    specs.push((
        "firefox",
        "Mozilla Firefox",
        collect(&[&pf, &pf86, &local], &[r"Mozilla Firefox\firefox.exe"]),
    ));
    specs.push((
        "vivaldi",
        "Vivaldi",
        collect(&[&local, &pf, &pf86], &[r"Vivaldi\Application\vivaldi.exe"]),
    ));
    specs.push((
        "opera",
        "Opera",
        collect(
            &[&local, &pf, &pf86],
            &[r"Programs\Opera\opera.exe", r"Opera\opera.exe"],
        ),
    ));
    specs
}

fn resolve_browser_exe(browser_id: &str) -> Option<PathBuf> {
    for (id, _, paths) in known_browser_specs() {
        if id == browser_id {
            if let Some(found) = paths.into_iter().find(|p| p.is_file()) {
                return Some(found);
            }
        }
    }
    None
}

#[tauri::command]
pub fn detect_installed_browsers() -> Vec<BrowserOption> {
    let mut out = Vec::new();
    for (id, name, paths) in known_browser_specs() {
        if paths.iter().any(|p| p.is_file()) {
            out.push(BrowserOption {
                id: id.to_string(),
                name: name.to_string(),
            });
        }
    }
    out.push(BrowserOption {
        id: "default".to_string(),
        name: "System Default Browser".to_string(),
    });
    out
}

#[tauri::command]
pub fn open_url_in_browser(url: String, browser: String) -> AppResult<()> {
    let safe_url = normalize_job_url(&url)
        .ok_or_else(|| AppError::Msg("Invalid URL (must start with http:// or https://)".into()))?;

    let b = browser.trim().to_lowercase();
    if !b.is_empty() && b != "default" {
        if let Some(exe) = resolve_browser_exe(&b) {
            Command::new(exe)
                .arg(&safe_url)
                .spawn()
                .map_err(|e| AppError::Msg(format!("Failed to launch browser: {e}")))?;
            return Ok(());
        }
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &safe_url])
            .spawn()
            .map_err(|e| AppError::Msg(format!("Failed to open URL: {e}")))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = safe_url;
        return Err(AppError::Msg("Use system opener for non-Windows".into()));
    }
    Ok(())
}

static RE_JOBDIVA_ID: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:jobdiva\s*#|opt\.?\s*#|req(?:uisition)?\s*#?|job\s*id\s*:)\s*#?\s*([A-Za-z0-9-]+)")
        .expect("valid jobdiva id regex")
});

static RE_BILL_RATE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)bill\s*rate\s*:\s*([^\n\r|]+)").expect("valid bill rate regex")
});

static RE_PAY_RATE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)pay\s*rate\s*:\s*([^\n\r|]+)").expect("valid pay rate regex")
});

static RE_CITY_STATE_ZIP: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\b([A-Za-z][A-Za-z.\s-]{1,40}),\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b")
        .expect("valid city state regex")
});

static RE_HTTP_URL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"https?://[^\s<>]+").expect("valid url regex")
});

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct JobDivaPageSnapshot {
    pub ui_mode: Option<String>,
    pub job_id: Option<String>,
    pub title: Option<String>,
    pub client_name: Option<String>,
    pub hiring_manager: Option<String>,
    pub location: Option<String>,
    pub work_model: Option<String>,
    pub contract_type: Option<String>,
    pub bill_rate: Option<String>,
    pub pay_rate: Option<String>,
    pub status: Option<String>,
    pub job_url: Option<String>,
    pub raw_page_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobDivaSyncResult {
    pub action: String, // "created" | "updated"
    pub job: JobWithStats,
    pub client_created: bool,
    pub ai_used: bool,
    pub provider_used: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobDivaLookupResult {
    pub exists: bool,
    pub job: Option<JobWithStats>,
}

#[derive(Debug, Clone, Serialize)]
pub struct JobDivaSyncProgressEvent {
    pub stage: String, // "saving" | "done" | "error"
    pub message: String,
    pub job_id: Option<String>,
}

pub fn normalize_jobdiva_status(raw: &str) -> Option<&'static str> {
    let lower = raw.trim().to_lowercase();
    if lower.is_empty() {
        return None;
    }
    // Never confuse JobDiva Priority / Coverage pills or dropdown arrow glyphs with Job Status
    if lower.contains("covered")
        || lower.contains("focus")
        || lower.chars().all(|c| "▼▾▲▴▸►v^ ".contains(c))
    {
        return None;
    }
    if lower.contains("on hold") || lower == "on_hold" || lower == "hold" || lower == "paused" {
        return Some("on_hold");
    }
    if lower.contains("closed")
        || lower == "close"
        || lower.contains("filled")
        || lower.contains("cancelled")
        || lower.contains("canceled")
        || lower.contains("expired")
        || lower.contains("dead")
    {
        return Some("closed");
    }
    if lower == "open" || lower == "active" || lower.contains("reopen") || lower.contains("re-open")
    {
        return Some("active");
    }
    None
}

pub fn normalize_jobdiva_work_model(raw: &str) -> Option<&'static str> {
    let lower = raw.trim().to_lowercase();
    if lower.is_empty() {
        return None;
    }
    if lower.contains("hybrid") {
        return Some("Hybrid");
    }
    if lower.contains("remote") || lower.contains("wfh") || lower.contains("telecommute") {
        return Some("Remote");
    }
    if lower.contains("onsite")
        || lower.contains("on-site")
        || lower.contains("on site")
        || lower.contains("in office")
        || lower.contains("in-office")
    {
        return Some("Onsite");
    }
    None
}

pub fn normalize_jobdiva_contract_type(raw: &str) -> Option<&'static str> {
    let lower = raw.trim().to_lowercase();
    if lower.is_empty() {
        return None;
    }
    if lower.contains("right to hire")
        || lower.contains("contract to hire")
        || lower.contains("contract-to-hire")
        || lower.contains("temp to perm")
        || lower.contains("temp-to-hire")
        || lower == "cth"
        || lower == "c2h"
    {
        return Some("Contract-to-Hire");
    }
    if lower.contains("permanent")
        || lower == "perm"
        || lower.contains("direct hire")
        || lower.contains("full time")
        || lower.contains("full-time")
        || lower == "fte"
    {
        return Some("Permanent");
    }
    if lower.contains("contract")
        || lower.contains("w2")
        || lower.contains("c2c")
        || lower.contains("1099")
        || lower.contains("corp to corp")
        || lower.contains("corp-to-corp")
    {
        return Some("Contract");
    }
    None
}

pub fn clean_jobdiva_id(raw: &str) -> Option<String> {
    let mut s = raw.trim().to_string();
    for prefix in [
        "JobDiva #",
        "jobdiva #",
        "JobDiva#",
        "Opt. #",
        "Optional Ref#:",
        "Optional Ref#",
        "Req #",
        "REQ #",
        "#",
    ] {
        if let Some(rest) = s.strip_prefix(prefix) {
            s = rest.trim().to_string();
        }
    }
    let cleaned = s.trim().trim_matches(':').trim().to_string();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

pub fn clean_location_string(raw: &str) -> Option<String> {
    let cleaned = raw
        .replace('▼', " ")
        .replace('▾', " ")
        .replace('▲', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let trimmed = cleaned.trim().trim_end_matches(',').trim();
    if trimmed.is_empty() || trimmed == "----" {
        None
    } else {
        Some(trimmed.to_string())
    }
}

pub fn normalize_rate_string(raw: &str) -> Option<String> {
    let t = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() || t == "-" || t == "--" || t.eq_ignore_ascii_case("n/a") {
        return None;
    }

    let lower = t.to_lowercase();
    // Guard against placeholder/icon text like "$X - $1" accidentally scraped from DOM
    if lower.contains("$x") || lower == "x" {
        return None;
    }

    let unit = if lower.contains("/yr") || lower.contains("year") || lower.contains("annual") {
        "/yr"
    } else if lower.contains("/day") || lower.contains("per day") {
        "/day"
    } else if lower.contains("/wk") || lower.contains("week") {
        "/wk"
    } else {
        "/hr"
    };

    static RE_NUM: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\d[\d,]*(?:\.\d+)?").expect("valid rate number regex"));

    let mut nums: Vec<(f64, String)> = Vec::new();
    for m in RE_NUM.find_iter(&t) {
        let raw_num = m.as_str().replace(',', "");
        if let Ok(val) = raw_num.parse::<f64>() {
            if val > 0.0 {
                nums.push((val, raw_num));
            }
        }
    }

    match nums.len() {
        0 => None,
        1 => Some(format!("${}{unit}", nums[0].1)),
        _ => {
            let first = &nums[0];
            let last = &nums[nums.len() - 1];
            if (first.0 - last.0).abs() < f64::EPSILON {
                Some(format!("${}{unit}", first.1))
            } else if first.0 <= last.0 {
                Some(format!("${}-${}{unit}", first.1, last.1))
            } else {
                Some(format!("${}-${}{unit}", last.1, first.1))
            }
        }
    }
}

pub fn normalize_job_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return None;
    }
    let lower = trimmed.to_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        Some(trimmed.to_string())
    } else {
        None
    }
}

fn non_empty_opt(s: Option<String>) -> Option<String> {
    s.map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

pub fn deterministic_parse_raw_text(raw: &str) -> JobDivaPageSnapshot {
    let mut snap = JobDivaPageSnapshot {
        ui_mode: Some("paste".to_string()),
        ..Default::default()
    };

    let text = raw.replace("\r\n", "\n");
    if let Some(cap) = RE_JOBDIVA_ID.captures(&text) {
        snap.job_id = cap.get(1).map(|m| m.as_str().trim().to_string());
    }
    if let Some(cap) = RE_BILL_RATE.captures(&text) {
        snap.bill_rate = normalize_rate_string(cap.get(1).map_or("", |m| m.as_str()));
    }
    if let Some(cap) = RE_PAY_RATE.captures(&text) {
        snap.pay_rate = normalize_rate_string(cap.get(1).map_or("", |m| m.as_str()));
    }
    if let Some(cap) = RE_CITY_STATE_ZIP.captures(&text) {
        if let (Some(city), Some(st)) = (cap.get(1), cap.get(2)) {
            let city_clean = city.as_str().trim();
            let short_city = city_clean.rsplit(',').next().unwrap_or(city_clean).trim();
            snap.location = Some(format!("{short_city}, {}", st.as_str().to_uppercase()));
        }
    }
    if let Some(m) = RE_HTTP_URL.find(&text) {
        snap.job_url = normalize_job_url(m.as_str());
    }

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();
        if snap.status.is_none() {
            if let Some(st) = normalize_jobdiva_status(trimmed) {
                snap.status = Some(st.to_string());
            }
        }
        if snap.work_model.is_none() {
            if let Some(wm) = normalize_jobdiva_work_model(trimmed) {
                snap.work_model = Some(wm.to_string());
            }
        }
        if snap.contract_type.is_none() {
            if let Some(ct) = normalize_jobdiva_contract_type(trimmed) {
                snap.contract_type = Some(ct.to_string());
            }
        }
        if lower.starts_with("title:") || lower.starts_with("job title:") {
            if let Some((_, val)) = trimmed.split_once(':') {
                snap.title = non_empty_opt(Some(val.to_string()));
            }
        }
        if lower.starts_with("company") || lower.starts_with("client:") {
            if let Some((_, val)) = trimmed.split_once(':') {
                snap.client_name = non_empty_opt(Some(val.to_string()));
            }
        }
    }

    snap.raw_page_text = non_empty_opt(Some(text));
    snap
}

/// Normalizes authoritative DOM fields from JobDiva (zero LLM involvement).
pub fn normalize_jobdiva_snapshot(dom: &JobDivaPageSnapshot) -> JobDivaPageSnapshot {
    let job_id = non_empty_opt(dom.job_id.clone()).and_then(|v| clean_jobdiva_id(&v));
    let title = non_empty_opt(dom.title.clone());
    let location = non_empty_opt(dom.location.clone()).and_then(|l| clean_location_string(&l));
    let status = dom
        .status
        .as_deref()
        .and_then(normalize_jobdiva_status)
        .map(str::to_string);

    let raw_work_model = non_empty_opt(dom.work_model.clone());
    let work_model = raw_work_model
        .as_deref()
        .and_then(normalize_jobdiva_work_model)
        .map(str::to_string)
        .or(raw_work_model);

    let raw_contract = non_empty_opt(dom.contract_type.clone());
    let contract_type = raw_contract
        .as_deref()
        .and_then(normalize_jobdiva_contract_type)
        .map(str::to_string)
        .or(raw_contract);

    let bill_rate = non_empty_opt(dom.bill_rate.clone()).and_then(|r| normalize_rate_string(&r));
    let pay_rate = non_empty_opt(dom.pay_rate.clone()).and_then(|r| normalize_rate_string(&r));
    let job_url = dom.job_url.as_deref().and_then(normalize_job_url);

    JobDivaPageSnapshot {
        ui_mode: dom.ui_mode.clone(),
        job_id,
        title,
        client_name: non_empty_opt(dom.client_name.clone()),
        hiring_manager: non_empty_opt(dom.hiring_manager.clone()),
        location,
        work_model,
        contract_type,
        bill_rate,
        pay_rate,
        status,
        job_url,
        raw_page_text: dom.raw_page_text.clone(),
    }
}

pub fn lookup_job_by_job_id_in(
    conn: &rusqlite::Connection,
    job_id: &str,
) -> AppResult<JobDivaLookupResult> {
    let cleaned = clean_jobdiva_id(job_id).unwrap_or_else(|| job_id.trim().to_string());
    if cleaned.is_empty() {
        return Ok(JobDivaLookupResult {
            exists: false,
            job: None,
        });
    }
    let sql = format!("{JOB_SELECT} WHERE LOWER(TRIM(j.job_id)) = LOWER(TRIM(?1)) LIMIT 1");
    let job = conn
        .query_row(&sql, [cleaned], row_to_job_with_stats)
        .ok();
    Ok(JobDivaLookupResult {
        exists: job.is_some(),
        job,
    })
}

/// Upserts JobDiva core metadata + URL into SQLite.
/// - When creating a new job: imports all detected metadata (client, job_id, title,
///   location, work_model, contract_type, bill_rate, pay_rate, status, job_url).
/// - When the job already exists in RecDesk: RecDesk edits are final and NEVER overwritten;
///   only `status` updates when JobDiva's status actually changed (plus backfilling `job_url`
///   if the existing RecDesk record has no URL yet).
pub fn upsert_jobdiva_snapshot_in(
    conn: &rusqlite::Connection,
    raw_snapshot: &JobDivaPageSnapshot,
) -> AppResult<JobDivaSyncResult> {
    let merged = normalize_jobdiva_snapshot(raw_snapshot);

    let job_id = merged
        .job_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AppError::Msg("Could not find a JobDiva Job ID (#) on this page".into()))?;

    let existing: Option<(String, String, Option<String>)> = conn
        .query_row(
            "SELECT id, status, job_url FROM jobs WHERE LOWER(TRIM(job_id)) = LOWER(TRIM(?1)) LIMIT 1",
            [job_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .ok();

    if let Some((id, existing_status, existing_url)) = existing {
        let next_status = merged
            .status
            .as_deref()
            .filter(|s| *s != existing_status.as_str())
            .map(str::to_string);

        let backfill_url = if existing_url.as_deref().unwrap_or("").trim().is_empty() {
            merged.job_url.clone()
        } else {
            None
        };

        if next_status.is_none() && backfill_url.is_none() {
            let job = get_job_in(conn, &id)?;
            return Ok(JobDivaSyncResult {
                action: "unchanged".to_string(),
                job,
                client_created: false,
                ai_used: false,
                provider_used: None,
                warnings: Vec::new(),
            });
        }

        // Preserve every manually edited RecDesk field — only sync status (and empty URL backfill).
        let patch = JobInput {
            client_id: None,
            job_id: None,
            title: None,
            location: None,
            work_model: None,
            contract_type: None,
            bill_rate: None,
            pay_rate: None,
            job_url: backfill_url.map(Some),
            status: next_status.map(Some),
            refined_jd: None,
            boolean_strings: None,
            candidate_pitch: None,
            screening_questions: None,
            notes: None,
            closed_at: None,
        };

        let job = update_job_in(conn, &id, &patch)?;
        return Ok(JobDivaSyncResult {
            action: "updated".to_string(),
            job,
            client_created: false,
            ai_used: false,
            provider_used: None,
            warnings: Vec::new(),
        });
    }

    let title = merged
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AppError::Msg("Could not find a Job Title on this page".into()))?;

    let client_name = merged
        .client_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("JobDiva Imported");

    let existing_client_id: Option<String> = conn
        .query_row(
            "SELECT id FROM clients WHERE LOWER(TRIM(name)) = LOWER(TRIM(?1)) LIMIT 1",
            [client_name],
            |r| r.get(0),
        )
        .ok();

    let (client_id, client_created) = match existing_client_id {
        Some(cid) => (cid, false),
        None => {
            let created = create_client_in(
                conn,
                &ClientInput {
                    name: client_name.to_string(),
                    company: Some(client_name.to_string()),
                    email: None,
                    hiring_manager: non_empty_opt(merged.hiring_manager),
                    address: None,
                    notes: None,
                },
            )?;
            (created.id, true)
        }
    };

    let create_input = JobInput {
        client_id: Some(client_id),
        job_id: Some(job_id.to_string()),
        title: Some(title.to_string()),
        location: Some(merged.location),
        work_model: Some(merged.work_model),
        contract_type: Some(merged.contract_type),
        bill_rate: Some(merged.bill_rate),
        pay_rate: Some(merged.pay_rate),
        job_url: Some(merged.job_url),
        status: Some(Some(merged.status.unwrap_or_else(|| "active".to_string()))),
        refined_jd: Some(None),
        boolean_strings: Some(Vec::new()),
        candidate_pitch: Some(None),
        screening_questions: Some(Vec::new()),
        notes: Some(None),
        closed_at: None,
    };

    let job = create_job_in(conn, create_input)?;
    Ok(JobDivaSyncResult {
        action: "created".to_string(),
        job,
        client_created,
        ai_used: false,
        provider_used: None,
        warnings: Vec::new(),
    })
}

pub async fn sync_jobdiva_snapshot_inner(
    app: &AppHandle,
    state: &AppState,
    snapshot: JobDivaPageSnapshot,
) -> AppResult<JobDivaSyncResult> {
    let _ = app.emit(
        "jobdiva-sync-progress",
        JobDivaSyncProgressEvent {
            stage: "saving".to_string(),
            message: "Syncing JobDiva fields to RecDesk...".to_string(),
            job_id: snapshot.job_id.clone(),
        },
    );

    let result = {
        let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
        upsert_jobdiva_snapshot_in(&conn, &snapshot)?
    };

    let _ = app.emit(
        "jobdiva-sync-progress",
        JobDivaSyncProgressEvent {
            stage: "done".to_string(),
            message: format!(
                "{} #{} ({})",
                match result.action.as_str() {
                    "created" => "Imported",
                    "unchanged" => "Already up to date",
                    _ => "Updated status",
                },
                result.job.job.job_id,
                result.job.job.status
            ),
            job_id: Some(result.job.job.job_id.clone()),
        },
    );
    let _ = app.emit("jobdiva-synced", &result);
    Ok(result)
}

#[tauri::command]
pub async fn import_jobdiva_text(
    app: AppHandle,
    state: State<'_, AppState>,
    raw_text: String,
) -> AppResult<JobDivaSyncResult> {
    let trimmed = raw_text.trim();
    if trimmed.is_empty() {
        return Err(AppError::Msg("Pasted JobDiva text is empty".into()));
    }

    let snapshot = if trimmed.starts_with('{') {
        serde_json::from_str::<JobDivaPageSnapshot>(trimmed)
            .unwrap_or_else(|_| deterministic_parse_raw_text(trimmed))
    } else {
        deterministic_parse_raw_text(trimmed)
    };

    sync_jobdiva_snapshot_inner(&app, &state, snapshot).await
}

#[tauri::command]
pub async fn extract_jobdiva_preview(raw_text: String) -> AppResult<JobDivaPageSnapshot> {
    let trimmed = raw_text.trim();
    if trimmed.is_empty() {
        return Err(AppError::Msg("Pasted JobDiva text is empty".into()));
    }
    let snapshot = if trimmed.starts_with('{') {
        serde_json::from_str::<JobDivaPageSnapshot>(trimmed)
            .unwrap_or_else(|_| deterministic_parse_raw_text(trimmed))
    } else {
        deterministic_parse_raw_text(trimmed)
    };

    Ok(normalize_jobdiva_snapshot(&snapshot))
}
