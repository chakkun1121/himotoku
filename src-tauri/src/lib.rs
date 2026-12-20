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
#[cfg(desktop)]
mod metadata;
#[cfg(any(desktop, target_os = "android"))]
mod memory;
#[cfg(target_os = "linux")]
mod pinch;
#[cfg(target_os = "linux")]
mod recovery;
#[cfg(any(desktop, target_os = "android"))]
mod raster;
#[cfg(any(desktop, target_os = "android"))]
mod tiff_view;

#[cfg(any(desktop, target_os = "android"))]
use tauri::Manager;
#[cfg(target_os = "android")]
#[path = "mobile.rs"]
mod gallery;

#[cfg(desktop)]
#[tauri::command]
fn launch_url() -> Option<String> {
    let arg = std::env::args_os().nth(1)?.into_string().ok()?;
    let url = tauri::Url::parse(&arg).ok()?;
    matches!(url.scheme(), "http" | "https").then_some(arg)
}

#[cfg(desktop)]
#[tauri::command]
fn open_release(tag: String) -> Result<(), String> {
    let number = tag.strip_prefix('v').ok_or("Invalid tag")?;
    let valid = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    let base = match number.split_once("-beta.") {
        Some((base, n)) if valid(n) => base,
        _ => number,
    };
    if base.split('.').count() != 3 || !base.split('.').all(valid) {
        return Err("Invalid tag".into());
    }
    #[cfg(target_os = "windows")]
    let opener = "explorer.exe";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let opener = "xdg-open";
    let mut child = std::process::Command::new(opener)
        .arg(format!("https://github.com/chakkun1121/himotoku/releases/tag/{tag}"))
        .spawn()
        .map_err(|e| e.to_string())?;
    std::thread::spawn(move || { let _ = child.wait(); });
    Ok(())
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
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                pinch::install(&window)?;
                recovery::install(&window)?;
            }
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
        raster::metadata_header,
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
            gallery::image_info,
            metadata::image_tags,
            memory::tile_budget,
            gallery::remember_source,
            gallery::forget_source,
            launch_url,
            open_release,
            download::begin_download,
            download::write_chunk,
            download::finish_download,
            gallery::open_gallery,
            raster::metadata_header,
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
