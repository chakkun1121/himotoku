use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{DragDropEvent, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Gallery {
    recents: Mutex<()>,
    dropped: Mutex<Option<PathBuf>>,
    #[cfg(target_os = "macos")]
    finder: Mutex<Finder>,
    files: Mutex<Selections>,
}

#[derive(Default)]
struct Selections {
    generation: u64,
    paths: std::collections::HashMap<u64, Vec<PathBuf>>,
}

#[derive(serde::Serialize)]
pub struct Listing {
    id: u64,
    names: Vec<String>,
}

pub(crate) const EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "gif", "tif", "tiff", "jxl", "jp2", "j2k", "j2c", "jpc", "jfif",
    "jpe", "jpg2", "btf", "tf8", "bigtiff", "bmp",
];

pub(crate) fn supported(path: &Path) -> bool {
    path.extension()
        .and_then(|s| s.to_str())
        .is_some_and(|s| EXTENSIONS.iter().any(|ext| s.eq_ignore_ascii_case(ext)))
}

pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
        let state = window.state::<Gallery>();
        if let Ok(mut dropped) = state.dropped.lock() {
            *dropped = paths.first().cloned();
        }
        let _ = window.emit("image-dropped", ());
    }
}

// Finder may open a document before the webview has registered its listener.
#[cfg(target_os = "macos")]
#[derive(Default)]
struct Finder {
    ready: bool,
    pending: Option<PathBuf>,
}

fn filename(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

// Never accept a path from the webview. Only read indexed files from the current selection.
pub fn path(state: &Gallery, id: u64, index: usize) -> Result<PathBuf, String> {
    let path = {
        let files = state.files.lock().map_err(|_| "読込エラー")?;
        files
            .paths
            .get(&id)
            .and_then(|paths| paths.get(index))
            .cloned()
            .ok_or("画像がありません")?
    };
    if index != 0 && !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
        return Err("画像ファイルが見つかりません".into());
    }
    Ok(path)
}

#[cfg(target_os = "macos")]
pub use launch::finder_open;
use launch::launch_paths;
#[cfg(test)]
use open::siblings;
#[cfg(test)]
use recent::migrate_recent;
pub(crate) use recent::path_key;
use recent::{recent_dir, recent_entry, store_path};

pub(crate) mod info;
mod launch;
pub(crate) mod open;
mod recent;
#[cfg(test)]
mod tests;
