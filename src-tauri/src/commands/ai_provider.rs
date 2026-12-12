use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::Ordering;
use std::time::Duration;

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

use crate::ai_config::{
    apply_patch, save_config, AiConfig, AiProviderKind, AiSettingsPatch, AiSettingsView,
};
use crate::error::{AppError, AppResult};
use crate::AppState;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaModelInfo {
    pub name: String,
    pub size: u64,
    #[serde(default)]
    pub modified_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaStatus {
    pub state: String, // "ready" | "sleeping" | "missing"
    pub installed_binary: bool,
    pub models: Vec<OllamaModelInfo>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct OllamaPullProgress {
    pub model: String,
    pub status: String,
    pub completed: u64,
    pub total: u64,
    pub percent: f64,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AiConnectionTestResult {
    pub ok: bool,
    pub provider: AiProviderKind,
    pub model: String,
    pub latency_ms: u64,
    pub message: String,
}

#[derive(Debug, Deserialize)]
struct OllamaTagsResponse {
    #[serde(default)]
    models: Vec<OllamaModelInfo>,
}

fn is_loopback_url(url: &str) -> bool {
    let lower = url.to_lowercase();
    lower.starts_with("http://127.0.0.1")
        || lower.starts_with("http://localhost")
        || lower.starts_with("https://127.0.0.1")
        || lower.starts_with("https://localhost")
}

pub fn resolve_ollama_exe() -> Option<PathBuf> {
    if let Ok(path_var) = std::env::var("PATH") {
        let bin = if cfg!(windows) { "ollama.exe" } else { "ollama" };
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(bin);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    #[cfg(windows)]
    {
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let p = PathBuf::from(local_app).join("Programs").join("Ollama").join("ollama.exe");
            if p.is_file() {
                return Some(p);
            }
        }
        let prog = PathBuf::from(r"C:\Program Files\Ollama\ollama.exe");
        if prog.is_file() {
            return Some(prog);
        }
    }

    None
}

async fn fetch_ollama_tags(base_url: &str, timeout_ms: u64) -> Result<Vec<OllamaModelInfo>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .build()
        .map_err(|e| e.to_string())?;
    let endpoint = format!("{}/api/tags", base_url.trim_end_matches('/'));
    let resp = client.get(&endpoint).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Ollama returned HTTP {}", resp.status()));
    }
    let body: OllamaTagsResponse = resp.json().await.map_err(|e| e.to_string())?;
    Ok(body.models)
}

pub async fn check_ollama_status(base_url: &str) -> OllamaStatus {
    let installed_binary = resolve_ollama_exe().is_some();
    match fetch_ollama_tags(base_url, 900).await {
        Ok(models) => OllamaStatus {
            state: "ready".to_string(),
            installed_binary,
            models,
            message: "Ollama is running and ready".to_string(),
        },
        Err(_) if installed_binary || !is_loopback_url(base_url) => OllamaStatus {
            state: "sleeping".to_string(),
            installed_binary,
            models: Vec::new(),
            message: if is_loopback_url(base_url) {
                "Ollama is installed and asleep (auto-wakes on use)".to_string()
            } else {
                "Remote Ollama server is unreachable".to_string()
            },
        },
        Err(_) => OllamaStatus {
            state: "missing".to_string(),
            installed_binary: false,
            models: Vec::new(),
            message: "Ollama executable was not found on this machine".to_string(),
        },
    }
}

pub async fn ensure_ollama_running(base_url: &str) -> AppResult<()> {
    if fetch_ollama_tags(base_url, 800).await.is_ok() {
        return Ok(());
    }

    if !is_loopback_url(base_url) {
        return Err(AppError::Msg(format!(
            "Remote Ollama endpoint ({base_url}) is not reachable"
        )));
    }

    let exe = resolve_ollama_exe().ok_or_else(|| {
        AppError::Msg(
            "Ollama is not installed or not in PATH. Install Ollama or switch to a Cloud AI provider in Settings."
                .to_string(),
        )
    })?;

    let mut cmd = std::process::Command::new(exe);
    cmd.arg("serve")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn()
        .map_err(|e| AppError::Msg(format!("Failed to start Ollama: {e}")))?;

    for _ in 0..34 {
        tokio::time::sleep(Duration::from_millis(300)).await;
        if fetch_ollama_tags(base_url, 800).await.is_ok() {
            return Ok(());
        }
    }

    Err(AppError::Msg(
        "Ollama did not finish starting within 10 seconds".to_string(),
    ))
}

pub fn parse_json_payload<T: DeserializeOwned>(raw: &str) -> AppResult<T> {
    let trimmed = raw.trim();
    if let Ok(parsed) = serde_json::from_str::<T>(trimmed) {
        return Ok(parsed);
    }

    // Strip ```json ... ``` or ``` ... ``` markdown wrappers
    let unfenced = if trimmed.starts_with("```") {
        let without_open = trimmed
            .strip_prefix("```json")
            .or_else(|| trimmed.strip_prefix("```JSON"))
            .or_else(|| trimmed.strip_prefix("```"))
            .unwrap_or(trimmed)
            .trim();
        without_open
            .strip_suffix("```")
            .unwrap_or(without_open)
            .trim()
    } else {
        trimmed
    };

    if let Ok(parsed) = serde_json::from_str::<T>(unfenced) {
        return Ok(parsed);
    }

    // Extract outermost {...} object if model emitted brief prose before/after JSON
    if let (Some(start), Some(end)) = (unfenced.find('{'), unfenced.rfind('}')) {
        if end > start {
            if let Ok(parsed) = serde_json::from_str::<T>(&unfenced[start..=end]) {
                return Ok(parsed);
            }
        }
    }

    Err(AppError::Msg(
        "AI response could not be parsed as valid JSON".to_string(),
    ))
}

pub fn resolve_provider_endpoint(cfg: &AiConfig) -> AppResult<(String, String, String)> {
    match cfg.active_provider {
        AiProviderKind::Ollama => {
            if cfg.ollama_model.trim().is_empty() {
                return Err(AppError::Msg("Ollama model name cannot be empty".into()));
            }
            Ok((
                cfg.ollama_url.trim_end_matches('/').to_string(),
                String::new(),
                cfg.ollama_model.trim().to_string(),
            ))
        }
        AiProviderKind::Openai => {
            if cfg.openai_api_key.trim().is_empty() {
                return Err(AppError::Msg("OpenAI API key is not configured".into()));
            }
            Ok((
                "https://api.openai.com/v1".to_string(),
                cfg.openai_api_key.trim().to_string(),
                cfg.openai_model.trim().to_string(),
            ))
        }
        AiProviderKind::Groq => {
            if cfg.groq_api_key.trim().is_empty() {
                return Err(AppError::Msg("Groq API key is not configured".into()));
            }
            Ok((
                "https://api.groq.com/openai/v1".to_string(),
                cfg.groq_api_key.trim().to_string(),
                cfg.groq_model.trim().to_string(),
            ))
        }
        AiProviderKind::Openrouter => {
            if cfg.openrouter_api_key.trim().is_empty() {
                return Err(AppError::Msg("OpenRouter API key is not configured".into()));
            }
            Ok((
                "https://openrouter.ai/api/v1".to_string(),
                cfg.openrouter_api_key.trim().to_string(),
                cfg.openrouter_model.trim().to_string(),
            ))
        }
        AiProviderKind::Custom => {
            if cfg.custom_base_url.trim().is_empty() {
                return Err(AppError::Msg("Custom base URL is not configured".into()));
            }
            if cfg.custom_model.trim().is_empty() {
                return Err(AppError::Msg("Custom model ID is not configured".into()));
            }
            Ok((
                cfg.custom_base_url.trim_end_matches('/').to_string(),
                cfg.custom_api_key.trim().to_string(),
                cfg.custom_model.trim().to_string(),
            ))
        }
    }
}

pub async fn run_structured_completion<T: DeserializeOwned>(
    cfg: &AiConfig,
    system_prompt: &str,
    user_prompt: &str,
    schema_name: &str,
    json_schema: Value,
) -> AppResult<T> {
    if cfg.active_provider == AiProviderKind::Ollama {
        if cfg.ollama_auto_wake {
            ensure_ollama_running(&cfg.ollama_url).await?;
        }
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(90))
            .build()
            .map_err(|e| AppError::Msg(e.to_string()))?;
        let url = format!("{}/api/chat", cfg.ollama_url.trim_end_matches('/'));
        let body = json!({
            "model": cfg.ollama_model.trim(),
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt },
            ],
            "format": json_schema,
            "stream": false,
            "think": false,
            "keep_alive": cfg.ollama_keep_alive.trim(),
            "options": {
                "temperature": 0.0
            }
        });
        let resp = client
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|e| AppError::Msg(format!("Ollama request failed: {e}")))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let err_txt = resp.text().await.unwrap_or_default();
            if err_txt.to_lowercase().contains("not found") {
                return Err(AppError::Msg(format!(
                    "Ollama model '{}' is not downloaded yet. Pull it in Settings → AI & JobDiva Bridge.",
                    cfg.ollama_model
                )));
            }
            return Err(AppError::Msg(format!("Ollama error ({status}): {err_txt}")));
        }

        let val: Value = resp
            .json()
            .await
            .map_err(|e| AppError::Msg(format!("Invalid Ollama JSON envelope: {e}")))?;
        let content = val
            .pointer("/message/content")
            .and_then(|v| v.as_str())
            .ok_or_else(|| AppError::Msg("Ollama returned empty message content".into()))?;
        return parse_json_payload(content);
    }

    let (base_url, api_key, model) = resolve_provider_endpoint(cfg)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(40))
        .build()
        .map_err(|e| AppError::Msg(e.to_string()))?;
    let url = format!("{}/chat/completions", base_url.trim_end_matches('/'));

    let build_payload = |use_strict_schema: bool| -> Value {
        let response_format = if use_strict_schema {
            json!({
                "type": "json_schema",
                "json_schema": {
                    "name": schema_name,
                    "strict": true,
                    "schema": json_schema.clone()
                }
            })
        } else {
            json!({ "type": "json_object" })
        };

        let mut payload = json!({
            "model": model,
            "temperature": 0.0,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ],
            "response_format": response_format
        });

        if cfg.active_provider == AiProviderKind::Openrouter && use_strict_schema {
            payload["provider"] = json!({ "require_parameters": true });
        }
        payload
    };

    let send_once = |payload: Value| {
        let mut req = client.post(&url).json(&payload);
        if !api_key.is_empty() {
            req = req.bearer_auth(&api_key);
        }
        if cfg.active_provider == AiProviderKind::Openrouter {
            req = req.header("X-Title", "RecDesk");
        }
        req.send()
    };

    // Tier 1: strict json_schema; Tier 2: fallback to json_object if provider rejects schema
    let mut resp = send_once(build_payload(true))
        .await
        .map_err(|e| AppError::Msg(format!("AI request failed: {e}")))?;

    if resp.status().as_u16() == 400 || resp.status().as_u16() == 422 {
        resp = send_once(build_payload(false))
            .await
            .map_err(|e| AppError::Msg(format!("AI fallback request failed: {e}")))?;
    }

    if !resp.status().is_success() {
        let status = resp.status();
        let err_txt = resp.text().await.unwrap_or_default();
        return Err(AppError::Msg(format!("Provider returned HTTP {status}: {err_txt}")));
    }

    let val: Value = resp
        .json()
        .await
        .map_err(|e| AppError::Msg(format!("Invalid provider response: {e}")))?;
    let content = val
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::Msg("AI provider returned empty choices[0].message.content".into()))?;
    parse_json_payload(content)
}

#[tauri::command]
pub fn get_ai_settings(state: State<'_, AppState>) -> AppResult<AiSettingsView> {
    let cfg = state
        .ai_config
        .lock()
        .map_err(|e| AppError::Msg(e.to_string()))?;
    Ok(AiSettingsView::from(&*cfg))
}

#[tauri::command]
pub fn save_ai_settings(
    state: State<'_, AppState>,
    patch: AiSettingsPatch,
) -> AppResult<AiSettingsView> {
    let mut cfg = state
        .ai_config
        .lock()
        .map_err(|e| AppError::Msg(e.to_string()))?;
    apply_patch(&mut cfg, patch);
    save_config(&state.ai_config_path, &cfg)?;
    Ok(AiSettingsView::from(&*cfg))
}

#[tauri::command]
pub async fn ollama_status(state: State<'_, AppState>) -> AppResult<OllamaStatus> {
    let url = {
        let cfg = state
            .ai_config
            .lock()
            .map_err(|e| AppError::Msg(e.to_string()))?;
        cfg.ollama_url.clone()
    };
    Ok(check_ollama_status(&url).await)
}

#[tauri::command]
pub async fn ollama_wake(state: State<'_, AppState>) -> AppResult<OllamaStatus> {
    let url = {
        let cfg = state
            .ai_config
            .lock()
            .map_err(|e| AppError::Msg(e.to_string()))?;
        cfg.ollama_url.clone()
    };
    ensure_ollama_running(&url).await?;
    Ok(check_ollama_status(&url).await)
}

#[tauri::command]
pub async fn ollama_pull_model(
    app: AppHandle,
    state: State<'_, AppState>,
    model: String,
) -> AppResult<()> {
    let target = model.trim().to_string();
    if target.is_empty() {
        return Err(AppError::Msg("Model name cannot be empty".into()));
    }

    let url = {
        let cfg = state
            .ai_config
            .lock()
            .map_err(|e| AppError::Msg(e.to_string()))?;
        cfg.ollama_url.clone()
    };

    ensure_ollama_running(&url).await?;
    state.ollama_pull_cancel.store(false, Ordering::SeqCst);

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| AppError::Msg(e.to_string()))?;

    let pull_url = format!("{}/api/pull", url.trim_end_matches('/'));
    let mut resp = client
        .post(&pull_url)
        .json(&json!({ "model": target, "stream": true }))
        .send()
        .await
        .map_err(|e| AppError::Msg(format!("Failed to start model pull: {e}")))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(AppError::Msg(format!("Ollama pull failed ({status}): {body}")));
    }

    let mut buffer = String::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| AppError::Msg(format!("Stream interrupted: {e}")))?
    {
        if state.ollama_pull_cancel.load(Ordering::SeqCst) {
            return Err(AppError::Msg("Model download cancelled".into()));
        }
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(nl) = buffer.find('\n') {
            let line = buffer[..nl].trim().to_string();
            buffer.drain(..=nl);
            if line.is_empty() {
                continue;
            }
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
                    return Err(AppError::Msg(err.to_string()));
                }
                let status = v
                    .get("status")
                    .and_then(|s| s.as_str())
                    .unwrap_or("Downloading...")
                    .to_string();
                let completed = v.get("completed").and_then(|c| c.as_u64()).unwrap_or(0);
                let total = v.get("total").and_then(|t| t.as_u64()).unwrap_or(0);
                let percent = if total > 0 {
                    ((completed as f64 / total as f64) * 100.0).min(100.0)
                } else {
                    0.0
                };
                let done = status.eq_ignore_ascii_case("success");
                let _ = app.emit(
                    "ollama-pull-progress",
                    OllamaPullProgress {
                        model: target.clone(),
                        status,
                        completed,
                        total,
                        percent,
                        done,
                    },
                );
            }
        }
    }

    let _ = app.emit(
        "ollama-pull-progress",
        OllamaPullProgress {
            model: target,
            status: "Ready".to_string(),
            completed: 1,
            total: 1,
            percent: 100.0,
            done: true,
        },
    );
    Ok(())
}

#[tauri::command]
pub fn ollama_cancel_pull(state: State<'_, AppState>) {
    state.ollama_pull_cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub async fn test_ai_connection(state: State<'_, AppState>) -> AppResult<AiConnectionTestResult> {
    let cfg = {
        state
            .ai_config
            .lock()
            .map_err(|e| AppError::Msg(e.to_string()))?
            .clone()
    };

    #[derive(Deserialize)]
    struct PingResult {
        ok: bool,
    }

    let model_name = match cfg.active_provider {
        AiProviderKind::Ollama => cfg.ollama_model.clone(),
        AiProviderKind::Openai => cfg.openai_model.clone(),
        AiProviderKind::Groq => cfg.groq_model.clone(),
        AiProviderKind::Openrouter => cfg.openrouter_model.clone(),
        AiProviderKind::Custom => cfg.custom_model.clone(),
    };

    let started = std::time::Instant::now();
    let schema = json!({
        "type": "object",
        "properties": {
            "ok": { "type": "boolean" }
        },
        "required": ["ok"],
        "additionalProperties": false
    });

    let res: PingResult = run_structured_completion(
        &cfg,
        "Return strict JSON matching the schema.",
        "Respond with {\"ok\": true}.",
        "connection_ping",
        schema,
    )
    .await?;

    let elapsed = started.elapsed().as_millis() as u64;
    Ok(AiConnectionTestResult {
        ok: res.ok,
        provider: cfg.active_provider,
        model: model_name,
        latency_ms: elapsed,
        message: if res.ok {
            format!("Connected cleanly in {elapsed} ms")
        } else {
            "Unexpected verification payload".to_string()
        },
    })
}
