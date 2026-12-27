use super::*;

// tmpfs pages count against the same memory limit as the original bands.
// Check the opened file, including mounts reached through symlinks.
#[cfg(target_os = "linux")]
pub(super) fn spill_file(
    dirs: impl IntoIterator<Item = std::path::PathBuf>,
) -> Result<(std::path::PathBuf, File), String> {
    for dir in dirs {
        if !dir.is_absolute() || std::fs::create_dir_all(&dir).is_err() {
            continue;
        }
        let Ok(file) = tempfile::tempfile_in(&dir) else {
            continue;
        };
        let Ok(fs) = rustix::fs::fstatfs(&file) else {
            continue;
        };
        // Linux magic.h: TMPFS_MAGIC and RAMFS_MAGIC
        if matches!(fs.f_type as u32, 0x01021994 | 0x858458f6) {
            continue;
        }
        if fs2::available_space(&dir).unwrap_or_default() > RESERVE {
            return Ok((dir, file));
        }
    }
    Err(STORAGE_ERROR.into())
}

pub(crate) fn temporary() -> Result<(std::path::PathBuf, File), String> {
    #[cfg(target_os = "android")]
    let dir = crate::gallery::CACHE_DIR
        .get()
        .ok_or(STORAGE_ERROR)?
        .clone();
    #[cfg(any(windows, target_os = "macos"))]
    let dir = std::env::temp_dir();
    #[cfg(target_os = "linux")]
    let (dir, file) = spill_file(
        std::env::var_os("XDG_CACHE_HOME")
            .map(std::path::PathBuf::from)
            .into_iter()
            .chain(std::env::var_os("HOME").map(|p| std::path::Path::new(&p).join(".cache")))
            .chain([std::path::PathBuf::from("/var/tmp")]),
    )?;
    #[cfg(not(any(
        windows,
        target_os = "macos",
        target_os = "android",
        target_os = "linux"
    )))]
    let dir = std::env::temp_dir();
    #[cfg(not(target_os = "linux"))]
    let file = {
        std::fs::create_dir_all(&dir).map_err(|_| STORAGE_ERROR)?;
        tempfile::tempfile_in(&dir).map_err(|_| STORAGE_ERROR)?
    };
    Ok((dir, file))
}

impl Blocks {
    pub(super) fn new(width: usize, channels: usize, rows: usize) -> Result<Self, String> {
        let (dir, file) = temporary()?;
        Ok(Self {
            file,
            pending: None,
            restored: None,
            dir,
            offsets: vec![0],
            width,
            channels,
            rows,
            indices: HashMap::new(),
            slots: Vec::new(),
            last: 0,
            clock: 0,
            packed: Vec::new(),
        })
    }
}
