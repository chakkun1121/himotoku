#[cfg(target_os = "macos")]
use super::*;
#[tauri::command]
pub(crate) fn launch_url(#[allow(unused_variables)] app: tauri::AppHandle) -> Option<String> {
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

#[tauri::command]
pub(crate) fn open_release(tag: String) -> Result<(), String> {
    let number = tag.strip_prefix('v').ok_or("Invalid tag")?;
    let valid = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    let base = match number.split_once("-beta.") {
        Some((base, n)) if valid(n) => base,
        _ => number,
    };
    if base.split('.').count() != 3 || !base.split('.').all(valid) {
        return Err("Invalid tag".into());
    }
    open_external(&format!(
        "https://github.com/chakkun1121/himotoku/releases/tag/{tag}"
    ))
}

#[tauri::command]
pub(crate) fn open_help() -> Result<(), String> {
    open_external("https://himotoku.chakkun1121.com/help/")
}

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
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}
