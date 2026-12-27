#[cfg(desktop)]
mod align;
#[cfg(any(desktop, target_os = "android"))]
mod blocks;
#[cfg(any(desktop, target_os = "android"))]
#[path = "../../packages/archive/src/boxes.rs"]
mod boxes;
#[cfg(desktop)]
mod cli;
#[cfg(any(desktop, target_os = "android"))]
mod color;
#[cfg(desktop)]
mod download;
#[cfg(desktop)]
mod edit;
#[cfg(desktop)]
mod export_tags;
#[cfg(desktop)]
mod gallery;
#[cfg(any(desktop, target_os = "android"))]
mod jp2;
#[cfg(any(desktop, target_os = "android"))]
mod jxl;
#[cfg(any(desktop, target_os = "android"))]
mod memory;
#[cfg(desktop)]
mod metadata;
#[cfg(target_os = "linux")]
mod pinch;
#[cfg(any(desktop, target_os = "android"))]
mod raster;
#[cfg(target_os = "linux")]
mod recovery;
#[cfg(target_os = "linux")]
mod renderer;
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
mod links;
#[cfg(desktop)]
mod updates;
#[cfg(any(desktop, target_os = "android"))]
mod startup;
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    if cli::handled() {
        return;
    }
    let context = tauri::generate_context!();
    #[cfg(target_os = "linux")]
    renderer::prepare(&context.config().identifier);
    let app = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let app = app.manage(std::sync::Mutex::new(LinkLaunch::default()));
    #[cfg(any(desktop, target_os = "android"))]
    let app = startup::configure(app);
    let app = app.build(context).expect("アプリを起動できませんでした");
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
    app.run(|_, _event| {
        #[cfg(windows)]
        updates::windows::on_exit(_event);
    });
}
