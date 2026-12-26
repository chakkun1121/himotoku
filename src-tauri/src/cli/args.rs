use super::{OsString, PathBuf, Result, run, supported};

pub fn expand(args: impl Iterator<Item = OsString>) -> std::result::Result<Vec<PathBuf>, String> {
    let mut paths = Vec::new();
    for arg in args {
        let path = PathBuf::from(arg);
        let pattern = path.to_str().filter(|s| s.contains(['*', '?', '[']));
        if path.is_file() || pattern.is_none() {
            paths.push(path);
            continue;
        }
        let start = paths.len();
        for entry in glob::glob(pattern.unwrap()).map_err(|e| e.to_string())? {
            let file = entry.map_err(|e| e.to_string())?;
            if file.is_file() && supported(&file) {
                paths.push(file);
            }
        }
        if paths.len() == start {
            return Err(format!("該当する画像がありません: {}", path.display()));
        }
    }
    if paths.len() > 1 {
        for path in &mut paths {
            if !path.is_file() {
                return Err(format!("画像が見つかりません: {}", path.display()));
            }
            *path = path.canonicalize().map_err(|e| e.to_string())?;
        }
        paths.sort_by(|a, b| {
            natord::compare(
                &a.file_name().unwrap_or_default().to_string_lossy(),
                &b.file_name().unwrap_or_default().to_string_lossy(),
            )
            .then(a.cmp(b))
        });
        paths.dedup();
    }
    Ok(paths)
}

fn batch() -> Option<Result<()>> {
    let mut args: Vec<_> = std::env::args_os().skip(1).collect();
    let index = args.iter().position(|a| {
        let text = a.to_string_lossy();
        text.starts_with('-') && !(cfg!(target_os = "macos") && text.starts_with("-psn_"))
    })?;
    #[cfg(windows)]
    // The release binary uses the Windows GUI subsystem. Reuse the shell, if any.
    unsafe {
        use windows_sys::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};
        AttachConsole(ATTACH_PARENT_PROCESS);
    }
    let command = args.remove(index);
    Some(run(&command.to_string_lossy(), args, index))
}

pub fn handled() -> bool {
    if !std::env::args_os().nth(1).is_some_and(|arg| {
        let arg = arg.to_string_lossy();
        arg.starts_with("himotoku:") || arg.starts_with("himotoku-beta:")
    }) && let Some(result) = batch()
    {
        if let Err(error) = result {
            eprintln!("himotoku: {error}");
            std::process::exit(1);
        }
        return true;
    }
    false
}
