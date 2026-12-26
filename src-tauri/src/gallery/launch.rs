use super::*;

#[cfg(target_os = "macos")]
pub fn finder_open(app: &tauri::AppHandle, path: PathBuf) {
    let gallery = app.state::<Gallery>();
    let Ok(mut finder) = gallery.finder.lock() else {
        return;
    };
    if !finder.ready {
        finder.pending = Some(path);
        return;
    }
    drop(finder);
    if let Ok(mut dropped) = gallery.dropped.lock() {
        *dropped = Some(path);
    }
    let _ = app.emit("image-dropped", ());
}

pub(super) fn launch_paths(_gallery: &Gallery) -> Result<Vec<PathBuf>, String> {
    #[cfg(target_os = "macos")]
    if let Ok(mut finder) = _gallery.finder.lock() {
        finder.ready = true;
        if let Some(path) = finder.pending.take() {
            return Ok(vec![path]);
        }
    }
    // A desktop entry using %u can receive a local file URI or an ordinary path.
    #[cfg(target_os = "linux")]
    if let Some(arg) = std::env::args_os()
        .nth(1)
        .and_then(|s| s.into_string().ok())
        && arg.starts_with("file://")
    {
        let path = tauri::Url::parse(&arg)
            .ok()
            .and_then(|url| url.to_file_path().ok())
            .ok_or("画像のファイルURLが不正です")?;
        return Ok(vec![path]);
    }
    crate::cli::expand(std::env::args_os().skip(1))
}
