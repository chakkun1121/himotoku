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
#[cfg(desktop)]
mod export_tags;
#[cfg(any(desktop, target_os = "android"))]
mod memory;
#[cfg(target_os = "linux")]
mod pinch;
#[cfg(target_os = "linux")]
mod recovery;
#[cfg(target_os = "linux")]
mod renderer;
#[cfg(any(desktop, target_os = "android"))]
mod raster;
#[cfg(any(desktop, target_os = "android"))]
mod color;
#[cfg(any(desktop,target_os="android"))]
#[path="../../packages/archive/src/boxes.rs"]
mod boxes;
#[cfg(any(desktop, target_os = "android"))]
mod jp2;
#[cfg(any(desktop, target_os = "android"))]
mod jxl;
#[cfg(any(desktop, target_os = "android"))]
mod tiff_view;

#[cfg(any(desktop, target_os = "android"))]
use tauri::Manager;
#[cfg(target_os = "android")]
#[path = "mobile.rs"]
mod gallery;

// Finder can send a URL before the webview has attached its event listener.
#[cfg(target_os = "macos")]
#[derive(Default)]
struct LinkLaunch {
    ready: bool,
    pending: Option<String>,
}

#[cfg(desktop)]
#[tauri::command]
fn launch_url(#[allow(unused_variables)] app: tauri::AppHandle) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let state = app.state::<std::sync::Mutex<LinkLaunch>>();
        let mut link = state.lock().ok()?;
        link.ready = true;
        if let Some(url) = link.pending.take() {
            return Some(url);
        }
    }
    let arg = std::env::args_os().nth(1)?.into_string().ok()?;
    let url = tauri::Url::parse(&arg).ok()?;
    matches!(
        url.scheme(),
        "http" | "https" | "himotoku" | "himotoku-beta"
    )
    .then_some(arg)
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
    open_external(&format!("https://github.com/chakkun1121/himotoku/releases/tag/{tag}"))
}

#[cfg(desktop)]
#[tauri::command]
fn open_help() -> Result<(), String> {
    open_external("https://himotoku.chakkun1121.com/help/")
}

#[cfg(desktop)]
fn open_external(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let opener = "explorer.exe";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let opener = "xdg-open";
    let mut child = std::process::Command::new(opener)
        .arg(url)
        .spawn()
        .map_err(|e| e.to_string())?;
    std::thread::spawn(move || { let _ = child.wait(); });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    if !std::env::args_os().nth(1).is_some_and(|arg| {
        let arg = arg.to_string_lossy();
        arg.starts_with("himotoku:") || arg.starts_with("himotoku-beta:")
    }) && let Some(result) = cli::batch()
    {
        if let Err(error) = result {
            eprintln!("himotoku: {error}");
            std::process::exit(1);
        }
        return;
    }
    let context = tauri::generate_context!();
    #[cfg(target_os = "linux")]
    renderer::prepare(&context.config().identifier);
    let app = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let app = app.manage(std::sync::Mutex::new(LinkLaunch::default()));
    #[cfg(any(desktop, target_os = "android"))]
    let app = app
        .manage(raster::Cache::default())
        .setup(|app| {
            if let Ok(dir) = app.path().app_cache_dir() {
                blocks::history::init(dir);
            }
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
        gallery::mobile_history,
        memory::mobile_memory,
        memory::tile_budget,
        raster::metadata_header,
        blocks::history::image_digest,
        blocks::history::clear_image_cache,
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
            #[cfg(target_os = "linux")]
            renderer::software_rendering,
            gallery::image_info,
            metadata::image_tags,
            memory::tile_budget,
            gallery::remember_source,
            gallery::forget_source,
            launch_url,
            open_release,
            open_help,
            download::begin_download,
            download::write_chunk,
            download::finish_download,
            gallery::open_gallery,
            raster::metadata_header,
            blocks::history::image_digest,
            blocks::history::clear_image_cache,
            raster::dimensions,
            edit::sizes,
            align::align,
            align::cancel_align,
            edit::auto_trim,
            edit::export_scene,
            raster::tile
        ]);
    let app = app
        .build(context)
        .expect("アプリを起動できませんでした");
    #[cfg(target_os = "macos")]
    app.run(|handle, event| {
        if let tauri::RunEvent::Opened { urls } = event {
            if let Some(url) = urls
                .iter()
                .find(|url| matches!(url.scheme(), "himotoku" | "himotoku-beta"))
            {
                let state = handle.state::<std::sync::Mutex<LinkLaunch>>();
                if let Ok(mut link) = state.lock() {
                    if link.ready {
                        drop(link);
                        let _ = tauri::Emitter::emit(handle, "iiif-open", url.as_str());
                    } else {
                        link.pending = Some(url.to_string());
                    }
                }
            } else if let Some(path) = urls.iter().find_map(|url| url.to_file_path().ok()) {
                gallery::finder_open(handle, path);
            }
        }
    });
    #[cfg(not(target_os = "macos"))]
    app.run(|_, _| {});
}
