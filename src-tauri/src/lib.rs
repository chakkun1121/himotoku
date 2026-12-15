mod align;
mod edit;
mod gallery;
mod raster;

use std::{fs, io::ErrorKind};
use tauri::{Manager, ipc::Response};

#[tauri::command]
async fn startup_image(app: tauri::AppHandle) -> Result<Response, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for ext in ["png", "jpg", "jpeg", "webp", "svg"] {
        match fs::read(dir.join(format!("startup.{ext}"))) {
            Ok(bytes) => return Ok(Response::new(bytes)),
            Err(e) if e.kind() == ErrorKind::NotFound => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(Response::new(Vec::new()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(raster::Cache::default())
        .manage(gallery::Gallery::default())
        .on_window_event(gallery::on_window_event)
        .invoke_handler(tauri::generate_handler![
            startup_image,
            gallery::open_gallery,
            raster::dimensions,
            edit::sizes,
            align::align,
            edit::auto_trim,
            edit::export_scene,
            raster::tile
        ])
        .run(tauri::generate_context!())
        .expect("アプリを起動できませんでした");
}
