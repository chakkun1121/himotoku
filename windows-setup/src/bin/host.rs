#![windows_subsystem = "windows"]
use himotoku_setup::{EXE, Result, dialog, files, finish, registry, shell};
use std::{env, fs, path::Path, process::Command};

fn remove(root: &Path, silent: bool) -> Result<()> {
    if himotoku_setup::registration::location()?.as_deref() != Some(root) {
        return Err("インストール先が一致しません".into());
    }
    let purge = if silent {
        env::args_os()
            .skip(1)
            .any(|a| a.eq_ignore_ascii_case("/Purge"))
    } else {
        let Some(choice) = dialog::confirm_remove()? else {
            return Ok(());
        };
        choice
    };
    let guard = files::lock(root)?;
    let app = files::app(root);
    files::wait_closed(&root.join(EXE))?;
    files::wait_closed(&app)?;
    if purge {
        himotoku_setup::cleanup::personal_data()?;
    }
    for path in [app.as_path(), &root.join(EXE)] {
        if path.exists() {
            fs::remove_file(path)?;
        }
    }
    shell::update(root, true)?;
    registry::update(root, true)?;
    let _ = fs::remove_dir(app.parent().unwrap());
    self_replace::self_delete_outside_path(root)?;
    drop(guard);
    let _ = fs::remove_dir(root);
    Ok(())
}

fn run() -> Result<()> {
    let me = env::current_exe()?;
    let root = me.parent().ok_or("Invalid path")?;
    if me
        .file_name()
        .is_some_and(|s| s.eq_ignore_ascii_case("uninstall.exe"))
    {
        return remove(root, env::args_os().any(|a| a.eq_ignore_ascii_case("/S")));
    }
    let cli = env::args_os()
        .skip(1)
        .any(|a| a.to_string_lossy().starts_with('-'));
    if cli {
        use windows::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};
        unsafe {
            let _ = AttachConsole(ATTACH_PARENT_PROCESS);
        }
    }
    let mut child = Command::new(files::app(root))
        .args(env::args_os().skip(1))
        .spawn()?;
    if cli {
        std::process::exit(child.wait()?.code().unwrap_or(1))
    }
    Ok(())
}
fn main() {
    finish(run(), env::args_os().any(|a| a.eq_ignore_ascii_case("/S")))
}
