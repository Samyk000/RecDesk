mod ai_config;
mod bridge;
mod commands;
mod database;
mod error;
mod models;
mod rows;

#[cfg(test)]
mod tests;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicUsize};
use std::sync::Mutex;

use ai_config::{load_or_init_config, AiConfig};
use database::init_db;
use tauri::Manager;

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
    pub stale_jobs_held: AtomicUsize,
    pub ai_config: Mutex<AiConfig>,
    pub ai_config_path: PathBuf,
    pub ollama_pull_cancel: AtomicBool,
    pub bridge_port: AtomicU16,
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = init_db(&dir.join("workspace.db"))?;
            let stale_count = commands::job::auto_hold_stale_jobs(&conn).unwrap_or(0);
            let _ = commands::job::auto_close_held_jobs(&conn);

            let ai_cfg_path = dir.join("ai_config.json");
            let ai_cfg = load_or_init_config(&ai_cfg_path)?;
            let preferred_port = ai_cfg.bridge_port;

            app.manage(AppState {
                db: Mutex::new(conn),
                stale_jobs_held: AtomicUsize::new(stale_count),
                ai_config: Mutex::new(ai_cfg),
                ai_config_path: ai_cfg_path,
                ollama_pull_cancel: AtomicBool::new(false),
                bridge_port: AtomicU16::new(preferred_port),
            });

            bridge::start_loopback_bridge(app.handle().clone(), preferred_port);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // clients
            commands::client::get_clients,
            commands::client::get_client,
            commands::client::create_client,
            commands::client::update_client,
            commands::client::delete_client,
            // jobs
            commands::job::get_jobs,
            commands::job::get_job,
            commands::job::create_job,
            commands::job::update_job,
            commands::job::delete_job,
            commands::job::bulk_update_jobs,
            commands::job::delete_jobs,
            commands::job::get_stale_jobs_count,
            // candidates
            commands::candidate::get_candidates,
            commands::candidate::get_candidate,
            commands::candidate::create_candidate,
            commands::candidate::update_candidate,
            commands::candidate::delete_candidate,
            commands::candidate::delete_candidates,
            commands::candidate::bulk_update_candidates,
            commands::candidate::get_candidates_with_job,
            // dashboard / search
            commands::dashboard::get_dashboard_stats,
            commands::search::global_search,
            // data
            commands::data::export_data,
            commands::data::import_data,
            // files
            commands::files::attach_resume,
            commands::files::remove_resume,
            commands::files::rename_resume,
            commands::files::read_resume_bytes,
            commands::files::write_resume_bytes,
            // ai resume auto-fill
            commands::ai::parse_resume_text,
            // ai providers & ollama runtime
            commands::ai_provider::get_ai_settings,
            commands::ai_provider::save_ai_settings,
            commands::ai_provider::ollama_status,
            commands::ai_provider::ollama_wake,
            commands::ai_provider::ollama_pull_model,
            commands::ai_provider::ollama_cancel_pull,
            commands::ai_provider::test_ai_connection,
            // jobdiva sync & paste
            commands::jobdiva::import_jobdiva_text,
            commands::jobdiva::extract_jobdiva_preview,
            commands::jobdiva::detect_installed_browsers,
            commands::jobdiva::open_url_in_browser,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
