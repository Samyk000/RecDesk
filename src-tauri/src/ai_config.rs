use std::path::Path;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiProviderKind {
    Ollama,
    Openai,
    Groq,
    Openrouter,
    Custom,
}

impl Default for AiProviderKind {
    fn default() -> Self {
        Self::Ollama
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BridgeSyncMode {
    RefreshJdToo,
    StatusAndCore,
}

impl Default for BridgeSyncMode {
    fn default() -> Self {
        Self::RefreshJdToo
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AiConfig {
    pub ai_enabled: bool,
    pub active_provider: AiProviderKind,
    pub ollama_url: String,
    pub ollama_model: String,
    pub ollama_keep_alive: String,
    pub ollama_auto_wake: bool,
    pub openai_api_key: String,
    pub openai_model: String,
    pub groq_api_key: String,
    pub groq_model: String,
    pub openrouter_api_key: String,
    pub openrouter_model: String,
    pub custom_base_url: String,
    pub custom_api_key: String,
    pub custom_model: String,
    pub bridge_token: String,
    pub bridge_port: u16,
    pub resync_mode: BridgeSyncMode,
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            ai_enabled: true,
            active_provider: AiProviderKind::Ollama,
            ollama_url: "http://127.0.0.1:11434".to_string(),
            ollama_model: "qwen3:1.7b".to_string(),
            ollama_keep_alive: "5m".to_string(),
            ollama_auto_wake: true,
            openai_api_key: String::new(),
            openai_model: "gpt-4o-mini".to_string(),
            groq_api_key: String::new(),
            groq_model: "llama-3.3-70b-versatile".to_string(),
            openrouter_api_key: String::new(),
            openrouter_model: "openai/gpt-4o-mini".to_string(),
            custom_base_url: String::new(),
            custom_api_key: String::new(),
            custom_model: String::new(),
            bridge_token: generate_bridge_token(),
            bridge_port: 47831,
            resync_mode: BridgeSyncMode::RefreshJdToo,
        }
    }
}

pub fn generate_bridge_token() -> String {
    format!("rd_{}", Uuid::new_v4().simple())
}

pub fn mask_secret(secret: &str) -> String {
    let trimmed = secret.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 6 {
        return "•".repeat(chars.len());
    }
    let tail: String = chars[chars.len() - 4..].iter().collect();
    let head: String = chars[..2].iter().collect();
    format!("{head}••••{tail}")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiSettingsView {
    pub ai_enabled: bool,
    pub active_provider: AiProviderKind,
    pub ollama_url: String,
    pub ollama_model: String,
    pub ollama_keep_alive: String,
    pub ollama_auto_wake: bool,
    pub openai_model: String,
    pub openai_key_masked: String,
    pub has_openai_key: bool,
    pub groq_model: String,
    pub groq_key_masked: String,
    pub has_groq_key: bool,
    pub openrouter_model: String,
    pub openrouter_key_masked: String,
    pub has_openrouter_key: bool,
    pub custom_base_url: String,
    pub custom_model: String,
    pub custom_key_masked: String,
    pub has_custom_key: bool,
    pub bridge_token: String,
    pub bridge_port: u16,
    pub resync_mode: BridgeSyncMode,
}

impl From<&AiConfig> for AiSettingsView {
    fn from(c: &AiConfig) -> Self {
        Self {
            ai_enabled: c.ai_enabled,
            active_provider: c.active_provider,
            ollama_url: c.ollama_url.clone(),
            ollama_model: c.ollama_model.clone(),
            ollama_keep_alive: c.ollama_keep_alive.clone(),
            ollama_auto_wake: c.ollama_auto_wake,
            openai_model: c.openai_model.clone(),
            openai_key_masked: mask_secret(&c.openai_api_key),
            has_openai_key: !c.openai_api_key.trim().is_empty(),
            groq_model: c.groq_model.clone(),
            groq_key_masked: mask_secret(&c.groq_api_key),
            has_groq_key: !c.groq_api_key.trim().is_empty(),
            openrouter_model: c.openrouter_model.clone(),
            openrouter_key_masked: mask_secret(&c.openrouter_api_key),
            has_openrouter_key: !c.openrouter_api_key.trim().is_empty(),
            custom_base_url: c.custom_base_url.clone(),
            custom_model: c.custom_model.clone(),
            custom_key_masked: mask_secret(&c.custom_api_key),
            has_custom_key: !c.custom_api_key.trim().is_empty(),
            bridge_token: c.bridge_token.clone(),
            bridge_port: c.bridge_port,
            resync_mode: c.resync_mode,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct AiSettingsPatch {
    pub ai_enabled: Option<bool>,
    pub active_provider: Option<AiProviderKind>,
    pub ollama_url: Option<String>,
    pub ollama_model: Option<String>,
    pub ollama_keep_alive: Option<String>,
    pub ollama_auto_wake: Option<bool>,
    pub openai_api_key: Option<String>,
    pub openai_model: Option<String>,
    pub groq_api_key: Option<String>,
    pub groq_model: Option<String>,
    pub openrouter_api_key: Option<String>,
    pub openrouter_model: Option<String>,
    pub custom_base_url: Option<String>,
    pub custom_api_key: Option<String>,
    pub custom_model: Option<String>,
    pub resync_mode: Option<BridgeSyncMode>,
    pub regenerate_token: Option<bool>,
}

pub fn load_or_init_config(path: &Path) -> AppResult<AiConfig> {
    if path.exists() {
        let raw = std::fs::read_to_string(path)?;
        let mut cfg: AiConfig = serde_json::from_str(&raw).unwrap_or_default();
        if cfg.bridge_token.trim().is_empty() {
            cfg.bridge_token = generate_bridge_token();
            save_config(path, &cfg)?;
        }
        return Ok(cfg);
    }
    let cfg = AiConfig::default();
    save_config(path, &cfg)?;
    Ok(cfg)
}

pub fn save_config(path: &Path, cfg: &AiConfig) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| AppError::Msg(format!("Failed to serialize AI config: {e}")))?;
    std::fs::write(path, json)?;
    Ok(())
}

pub fn apply_patch(cfg: &mut AiConfig, patch: AiSettingsPatch) {
    if let Some(v) = patch.ai_enabled {
        cfg.ai_enabled = v;
    }
    if let Some(v) = patch.active_provider {
        cfg.active_provider = v;
    }
    if let Some(v) = patch.ollama_url {
        let t = v.trim().trim_end_matches('/').to_string();
        if !t.is_empty() {
            cfg.ollama_url = t;
        }
    }
    if let Some(v) = patch.ollama_model {
        let t = v.trim().to_string();
        if !t.is_empty() {
            cfg.ollama_model = t;
        }
    }
    if let Some(v) = patch.ollama_keep_alive {
        let t = v.trim().to_string();
        if !t.is_empty() {
            cfg.ollama_keep_alive = t;
        }
    }
    if let Some(v) = patch.ollama_auto_wake {
        cfg.ollama_auto_wake = v;
    }
    if let Some(v) = patch.openai_api_key {
        cfg.openai_api_key = v.trim().to_string();
    }
    if let Some(v) = patch.openai_model {
        let t = v.trim().to_string();
        if !t.is_empty() {
            cfg.openai_model = t;
        }
    }
    if let Some(v) = patch.groq_api_key {
        cfg.groq_api_key = v.trim().to_string();
    }
    if let Some(v) = patch.groq_model {
        let t = v.trim().to_string();
        if !t.is_empty() {
            cfg.groq_model = t;
        }
    }
    if let Some(v) = patch.openrouter_api_key {
        cfg.openrouter_api_key = v.trim().to_string();
    }
    if let Some(v) = patch.openrouter_model {
        let t = v.trim().to_string();
        if !t.is_empty() {
            cfg.openrouter_model = t;
        }
    }
    if let Some(v) = patch.custom_base_url {
        cfg.custom_base_url = v.trim().trim_end_matches('/').to_string();
    }
    if let Some(v) = patch.custom_api_key {
        cfg.custom_api_key = v.trim().to_string();
    }
    if let Some(v) = patch.custom_model {
        cfg.custom_model = v.trim().to_string();
    }
    if let Some(v) = patch.resync_mode {
        cfg.resync_mode = v;
    }
    if patch.regenerate_token == Some(true) {
        cfg.bridge_token = generate_bridge_token();
    }
}
