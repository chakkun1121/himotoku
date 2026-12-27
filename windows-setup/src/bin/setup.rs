#![windows_subsystem = "windows"]
use himotoku_setup::{EXE, Result, VERSION, dialog, files, finish, shell};
use std::{env, path::PathBuf, process::Command};
#[path = "../../../src-tauri/src/startup/preferences/store.rs"]
mod store;

fn flag(name: &str) -> bool {
    env::args_os().skip(1).any(|v| v.eq_ignore_ascii_case(name))
}

fn run(silent: bool) -> Result<()> {
    let installed = himotoku_setup::registration::location()?;
    // Legacy updaters append an unquoted /D= path, including spaces, as the last option.
    let args: Vec<_> = env::args().skip(1).collect();
    let custom = args
        .iter()
        .position(|s| s.starts_with("/D="))
        .map(|i| PathBuf::from(&args[i..].join(" ")[3..]));
    if installed.is_some() && custom.is_some() && installed != custom {
        return Err("既存のインストール先と一致しません".into());
    }
    let root = custom
        .or_else(|| installed.clone())
        .unwrap_or(shell::local()?);
    if installed.is_none()
        && (root.join(EXE).exists()
            || root.join("uninstall.exe").exists()
            || files::app(&root).exists())
    {
        return Err("既存ファイルを上書きできません".into());
    }
    let current = semver::Version::parse(VERSION)?;
    if himotoku_setup::registration::previous().is_some_and(|v| v > current) {
        return Err("新しい版が導入済みです".into());
    }
    let settings = store::directory(env!("identifier"))?;
    let (auto, start) = if silent {
        (!flag("/NoAutoUpdate"), flag("/R"))
    } else {
        let enabled = !flag("/NoAutoUpdate") && !store::flag(&settings, "manual-updates", None)?;
        let Some(choice) = dialog::choose(enabled)? else {
            return Ok(());
        };
        choice
    };
    let lock = files::lock(&root)?;
    files::install(
        &root,
        include_bytes!(env!("HIMO_HOST")),
        include_bytes!(env!("HIMO_APP")),
    )?;
    if !silent || !auto {
        store::flag(&settings, "manual-updates", Some(!auto))?;
    }
    drop(lock);
    if start {
        Command::new(root.join(EXE)).spawn()?;
    }
    Ok(())
}
fn main() {
    let silent = flag("/S");
    if !silent {
        // Private to this process. No font installation or registry entry.
        let font = include_bytes!("../../../assets/fonts/衡山毛筆フォント.ttf");
        let mut count = 0;
        unsafe {
            let _ = windows::Win32::Graphics::Gdi::AddFontMemResourceEx(
                font.as_ptr().cast(),
                font.len() as u32,
                None,
                &raw mut count,
            );
        }
    }
    finish(run(silent), silent);
}
