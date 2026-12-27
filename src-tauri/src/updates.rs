use std::env::consts;

fn suffix(os: &str, arch: &str, beta: bool, installed: bool) -> Option<String> {
    let (win, linux) = match arch {
        "aarch64" => ("arm64", "arm64"),
        "x86_64" => ("x64", "amd64"),
        _ => return None,
    };
    Some(match os {
        "macos" => "macos-universal.zip".into(),
        "linux" => format!("{}{linux}.AppImage", if beta { "linux-" } else { "" }),
        "windows" => {
            if installed {
                format!("windows-{win}-setup.exe")
            } else {
                format!("windows-{win}.exe")
            }
        }
        _ => return None,
    })
}

#[tauri::command]
pub(crate) fn update_suffix() -> Result<String, String> {
    #[cfg(windows)]
    let installed = launch::root().is_ok();
    #[cfg(not(windows))]
    let installed = false;
    suffix(
        consts::OS,
        consts::ARCH,
        env!("CARGO_PKG_VERSION").contains("-beta."),
        installed,
    )
    .ok_or_else(|| "未対応の端末です".into())
}

fn download_url(tag: &str, beta: bool, file: &str) -> Result<String, String> {
    let number = tag.strip_prefix('v').ok_or("Invalid tag")?;
    let valid = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    let base = match number.split_once("-beta.") {
        Some((base, n)) if beta && valid(n) => base,
        None if !beta => number,
        _ => return Err("Invalid channel".into()),
    };
    if base.split('.').count() != 3 || !base.split('.').all(valid) {
        return Err("Invalid tag".into());
    }
    let prefix = if beta {
        format!("himotoku-beta-{tag}")
    } else {
        "himotoku".into()
    };
    Ok(format!(
        "https://github.com/chakkun1121/himotoku/releases/download/{tag}/{prefix}-{file}"
    ))
}

#[tauri::command]
pub(crate) async fn open_release(app: tauri::AppHandle, tag: String) -> Result<(), String> {
    let beta = env!("CARGO_PKG_VERSION").contains("-beta.");
    let file = update_suffix()?;
    let url = download_url(&tag, beta, &file)?;
    #[cfg(windows)]
    if file.ends_with("-setup.exe") {
        use tauri::Manager;
        let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
        return tauri::async_runtime::spawn_blocking(move || windows::stage(&tag, &url, &cache))
            .await
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    let _ = app;
    super::links::open_external(&url)
}

#[cfg(test)]
mod tests;

#[cfg(any(windows, test))]
mod installer;
#[cfg(windows)]
mod launch;
#[cfg(windows)]
pub(crate) mod windows;
