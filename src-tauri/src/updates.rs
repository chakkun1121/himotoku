use std::env::{consts, current_exe};

fn suffix(os: &str, arch: &str, beta: bool, exe: &str) -> Option<String> {
    let (win, linux) = match arch {
        "aarch64" => ("arm64", "arm64"),
        "x86_64" => ("x64", "amd64"),
        _ => return None,
    };
    Some(match os {
        "macos" => "macos-universal.zip".into(),
        "linux" => format!("{}{linux}.AppImage", if beta { "linux-" } else { "" }),
        "windows" => {
            // The installed executable omits the architecture from its name.
            let portable = format!("windows-{win}.exe");
            if exe.ends_with(&format!("-{portable}")) {
                portable
            } else {
                format!("windows-{win}-setup.exe")
            }
        }
        _ => return None,
    })
}

#[tauri::command]
pub(crate) fn update_suffix() -> Result<String, String> {
    let path = current_exe().unwrap_or_default();
    suffix(
        consts::OS,
        consts::ARCH,
        env!("CARGO_PKG_VERSION").contains("-beta."),
        path.file_name().and_then(|s| s.to_str()).unwrap_or(""),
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
pub(crate) fn open_release(tag: String) -> Result<(), String> {
    let beta = env!("CARGO_PKG_VERSION").contains("-beta.");
    let url = download_url(&tag, beta, &update_suffix()?)?;
    super::links::open_external(&url)
}

#[cfg(test)]
mod tests;
