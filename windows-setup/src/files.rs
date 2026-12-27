use crate::{EXE, Result, VERSION, registry};
use std::{
    fs,
    io::Write,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

pub fn app(root: &Path) -> PathBuf {
    root.join(format!("v{VERSION}")).join(EXE)
}

pub fn lock(root: &Path) -> Result<fs::File> {
    if !root.is_absolute() || root.parent().is_none() || root.to_string_lossy().contains(';') {
        return Err("インストール先を確認してください".into());
    }
    fs::create_dir_all(root)?;
    if fs::symlink_metadata(root)?.file_attributes() & 0x400 != 0 {
        return Err("リンク先にはインストールできません".into());
    }
    Ok(fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .share_mode(0)
        .custom_flags(0x04000000)
        .open(root.join(".himotoku-install.lock"))?)
}

pub fn wait_closed(path: &Path) -> Result<()> {
    for _ in 0..100 {
        if !path.exists()
            || fs::OpenOptions::new()
                .write(true)
                .share_mode(0)
                .open(path)
                .is_ok()
        {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    Err("ひもとくを閉じてから再実行してください".into())
}

fn write(path: &Path, data: &[u8]) -> Result<()> {
    let mut file = NamedTempFile::new_in(path.parent().ok_or("Invalid target")?)?;
    file.write_all(data)?;
    file.as_file().sync_all()?;
    file.persist(path)?;
    Ok(())
}

pub fn install(root: &Path, host: &[u8], payload: &[u8]) -> Result<()> {
    let old = crate::registration::previous();
    let target = app(root);
    let dir = target.parent().unwrap();
    if !dir.exists() {
        fs::create_dir(dir)?;
    }
    if fs::symlink_metadata(dir)?.file_attributes() & 0x400 != 0 {
        return Err("Invalid target".into());
    }
    wait_closed(&root.join(EXE))?;
    if let Some(previous) = &old {
        wait_closed(&root.join(format!("v{previous}")).join(EXE))?;
    }
    write(&target, payload)?;
    write(&root.join("uninstall.exe"), host)?;
    // The launcher encodes its own version. Switch only once the payload is complete.
    write(&root.join(EXE), host)?;
    registry::update(root, false)?;
    crate::shell::update(root, false)?;
    if let Some(previous) = old {
        let folder = root.join(format!("v{previous}"));
        if folder != dir
            && fs::symlink_metadata(&folder).is_ok_and(|m| m.file_attributes() & 0x400 == 0)
        {
            let _ = fs::remove_file(folder.join(EXE));
            let _ = fs::remove_dir(folder);
        }
    }
    Ok(())
}
