#[cfg(desktop)]
mod align;
#[cfg(desktop)]
mod download;
#[cfg(desktop)]
mod edit;
#[cfg(desktop)]
mod gallery;
#[cfg(desktop)]
mod raster;

#[cfg(desktop)]
use std::{fs, io::ErrorKind};
#[cfg(desktop)]
use tauri::{Manager, ipc::Response};

#[cfg(desktop)]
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

#[cfg(desktop)]
#[tauri::command]
fn launch_url() -> Option<String> {
    let arg = std::env::args_os().nth(1)?.into_string().ok()?;
    let url = tauri::Url::parse(&arg).ok()?;
    matches!(url.scheme(), "http" | "https").then_some(arg)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default();
    #[cfg(desktop)]
    let app = app
        .plugin(tauri_plugin_dialog::init())
        .manage(raster::Cache::default())
        .manage(gallery::Gallery::default())
        .manage(download::Download::default())
        .on_window_event(gallery::on_window_event)
        .invoke_handler(tauri::generate_handler![
            startup_image,
            launch_url,
            download::begin_download,
            download::write_chunk,
            download::finish_download,
            gallery::open_gallery,
            raster::dimensions,
            edit::sizes,
            align::align,
            edit::auto_trim,
            edit::export_scene,
            raster::tile
        ]);
    app.run(tauri::generate_context!())
        .expect("アプリを起動できませんでした");
}
