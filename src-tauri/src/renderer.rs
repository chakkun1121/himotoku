use std::{env, io, path::PathBuf};

const FLAGS: [&str; 3] = [
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    "WEBKIT_DISABLE_COMPOSITING_MODE",
    "LIBGL_ALWAYS_SOFTWARE",
];

// WebKit reads these flags before Tauri's path resolver becomes available.
fn setting(dir: PathBuf, enabled: Option<bool>) -> io::Result<bool> {
    crate::startup::preferences::flag(&dir, "software-rendering", enabled)
}

#[tauri::command]
pub fn software_rendering(app: tauri::AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    configure(&app.config().identifier, enabled).map_err(|err| err.to_string())
}

pub fn configure(identifier: &str, enabled: Option<bool>) -> io::Result<bool> {
    setting(crate::startup::preferences::directory(identifier)?, enabled)
}

fn flags(software: bool, tight: bool) -> &'static [&'static str] {
    if software {
        &FLAGS
    } else if tight {
        &FLAGS[..1]
    } else {
        &[]
    }
}

pub fn prepare(identifier: &str) {
    use std::os::unix::process::CommandExt;
    let software = configure(identifier, None).unwrap_or(false);
    let desired = flags(
        software,
        !software && crate::memory::Memory::current().tight_for_webkit(),
    );
    let mut missing = desired
        .iter()
        .filter(|key| env::var_os(key).is_none())
        .peekable();
    if missing.peek().is_none() {
        return;
    }
    // Re-exec once with only missing variables. Keep explicit overrides and the file arguments.
    let error = std::process::Command::new("/proc/self/exe")
        .args(env::args_os().skip(1))
        .envs(missing.map(|key| (key, "1")))
        .exec();
    eprintln!("WebKit の描画設定を適用できませんでした: {error}");
}

#[cfg(test)]
mod tests;
