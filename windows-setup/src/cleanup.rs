use crate::{Result, shell};
use std::{env, fs, io, os::windows::fs::MetadataExt, path::Path};
use windows::Win32::UI::Shell::{FOLDERID_LocalAppData, FOLDERID_RoamingAppData};

const ID: &str = env!("identifier");

// Never follow redirected app directories or paths recorded in history.
fn metadata(path: &Path) -> Result<Option<fs::Metadata>> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
        Ok(m) if m.file_attributes() & 0x400 != 0 => {
            Err(format!("リンク先は削除できません: {}", path.display()).into())
        }
        Ok(m) => Ok(Some(m)),
    }
}

fn clean(base: &Path, files: &[&str], dirs: &[&str]) -> Result<()> {
    let dir = base.join(ID);
    if metadata(&dir)?.is_none() {
        return Ok(());
    }
    for name in files {
        let file = dir.join(name);
        if metadata(&file)?.is_some() {
            fs::remove_file(file)?;
        }
    }
    for name in dirs {
        let folder = dir.join(name);
        if metadata(&folder)?.is_some() {
            if *name == "recent" {
                // Only the gallery's 16-digit keys are ours. Never read the target path.
                for entry in fs::read_dir(&folder)? {
                    let path = entry?.path();
                    if path.extension().is_some_and(|e| e == "json")
                        && path.file_stem().and_then(|v| v.to_str()).is_some_and(|s| {
                            s.len() == 16 && s.bytes().all(|b| b.is_ascii_hexdigit())
                        })
                        && metadata(&path)?.is_some_and(|m| m.is_file())
                    {
                        fs::remove_file(path)?;
                    }
                }
                if fs::read_dir(&folder)?.next().is_none() {
                    fs::remove_dir(folder)?;
                }
            } else {
                fs::remove_dir_all(folder)?;
            }
        }
    }
    // Keep any unrelated files and their parent directory.
    if fs::read_dir(&dir)?.next().is_none() {
        fs::remove_dir(&dir)?;
    }
    Ok(())
}

pub fn personal_data() -> Result<()> {
    let config = env::home_dir().ok_or("No home")?.join(".config");
    if metadata(&config)?.is_some() {
        clean(
            &config,
            &[
                "settings.json",
                "settings.lock",
                "manual-updates",
                "software-rendering",
            ],
            &[],
        )?;
    }
    clean(
        &shell::folder(&FOLDERID_RoamingAppData)?,
        &["recent.json"],
        &["recent"],
    )?;
    // WebView2 stores history, thumbnails and old localStorage settings in its profile.
    clean(
        &shell::folder(&FOLDERID_LocalAppData)?,
        &[],
        &["EBWebView", "decoded-v1"],
    )?;
    Ok(())
}
