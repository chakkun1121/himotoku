#[cfg(desktop)]
mod align;
#[cfg(any(desktop, target_os = "android"))]
mod blocks;
#[cfg(desktop)]
mod cli;
#[cfg(desktop)]
mod download;
#[cfg(desktop)]
mod edit;
#[cfg(desktop)]
mod gallery;
#[cfg(any(desktop, target_os = "android"))]
mod memory;
#[cfg(any(desktop, target_os = "android"))]
mod raster;

#[cfg(desktop)]
use std::{fs, io::ErrorKind};
#[cfg(any(desktop, target_os = "android"))]
use tauri::Manager;
#[cfg(desktop)]
use tauri::ipc::Response;
#[cfg(target_os = "android")]
#[path = "mobile.rs"]
mod gallery;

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

// WebKit chooses its Linux renderer before the first window is created.
// Preserve explicit overrides and keep the fallback local to this process.
#[cfg(target_os = "linux")]
fn prefer_small_renderer() {
    use std::os::unix::process::CommandExt;
    const KEY: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
    if std::env::var_os(KEY).is_some() || !memory::Memory::current().tight_for_webkit() {
        return;
    }
    // Re-exec once with the flag instead of mutating a shared process environment.
    let error = std::process::Command::new("/proc/self/exe")
        .args(std::env::args_os().skip(1))
        .env(KEY, "1")
        .exec();
    eprintln!("WebKit の省メモリ起動に失敗しました: {error}");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    if let Some(result) = cli::batch() {
        if let Err(error) = result {
            eprintln!("himotoku: {error}");
            std::process::exit(1);
        }
        return;
    }
    #[cfg(target_os = "linux")]
    prefer_small_renderer();
    let app = tauri::Builder::default();
    #[cfg(any(desktop, target_os = "android"))]
    let app = app
        .manage(raster::Cache::default())
        .setup(|app| {
            #[cfg(target_os = "android")]
            gallery::CACHE_DIR.set(app.path().app_cache_dir()?).ok();
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                handle.state::<raster::Cache>().watch(|| {
                    #[cfg(desktop)]
                    let _ = tauri::Emitter::emit(&handle, "iiif-trim", ());
                });
            });
            Ok(())
        })
        .manage(gallery::Gallery::default());
    #[cfg(target_os = "android")]
    let app = app.invoke_handler(tauri::generate_handler![
        gallery::mobile_source,
        gallery::mobile_release,
        memory::mobile_memory,
        raster::dimensions,
        raster::tile
    ]);
    #[cfg(desktop)]
    let app = app
        .plugin(tauri_plugin_dialog::init())
        .manage(download::Download::default())
        .manage(align::Alignment::default())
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
            align::cancel_align,
            edit::auto_trim,
            edit::export_scene,
            raster::tile
        ]);
    let app = app
        .build(tauri::generate_context!())
        .expect("アプリを起動できませんでした");
    #[cfg(target_os = "macos")]
    app.run(|handle, event| {
        if let tauri::RunEvent::Opened { urls } = event {
            if let Some(path) = urls.iter().find_map(|url| url.to_file_path().ok()) {
                gallery::finder_open(handle, path);
            }
        }
    });
    #[cfg(not(target_os = "macos"))]
    app.run(|_, _| {});
}
