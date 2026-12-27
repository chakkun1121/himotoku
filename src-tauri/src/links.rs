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
pub(crate) fn open_help() -> Result<(), String> {
    open_external("https://himotoku.chakkun1121.com/help/")
}

pub(super) fn open_external(url: &str) -> Result<(), String> {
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
