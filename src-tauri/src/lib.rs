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

#[tauri::command]
fn launch_filename() -> Option<String> {
    let path = std::path::PathBuf::from(std::env::args_os().nth(1)?);
    Some(path.file_name()?.to_string_lossy().into_owned())
}

// Only accept a file supplied by the operating system at launch.
// The webview cannot pass arbitrary paths to this command.
#[tauri::command]
async fn launch_image() -> Result<Response, String> {
    let Some(arg) = std::env::args_os().nth(1) else {
        return Ok(Response::new(Vec::new()));
    };
    let path = std::path::PathBuf::from(arg);
    if !path.is_file() {
        return Err("画像ファイルが見つかりません".into());
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("空のファイルです".into());
    }
    Ok(Response::new(bytes))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![startup_image, launch_image, launch_filename])
        .run(tauri::generate_context!())
        .expect("アプリを起動できませんでした");
}
