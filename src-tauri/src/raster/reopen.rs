use super::*;

// Invoke separately with a real scan on a disk-backed filesystem.
#[test]
#[ignore = "requires HIMOTOKU_SCAN_FIXTURE and space for the compressed scan"]
fn reopen_scan() -> Result<(), String> {
    let file = std::path::PathBuf::from(std::env::var_os("HIMOTOKU_SCAN_FIXTURE").unwrap());
    let dir = tempfile::tempdir_in(".").unwrap();
    history::init(dir.path().to_path_buf());
    let active = AtomicU64::new(1);
    let p = Progress {
        generation: 1,
        active: &active,
        percent: tauri::ipc::Channel::new(|_| Ok(())),
        preview: tauri::ipc::Channel::new(|_| Ok(())),
    };
    let start = std::time::Instant::now();
    history::identify(&dir.path().join("decoded-v1"), &file).unwrap();
    let original = scanlines(&file, Some(&p), 64 << 20)?.unwrap();
    let (w, h) = original.dimensions();
    let region = Region {
        x: w - 140,
        y: h - 140,
        w: 128,
        h: 128,
        step: 1,
    };
    let expected = original.tile(region)?;
    if let Pixels::Large { bands, small, .. } = &original {
        bands.lock().unwrap().retain(&file, small);
    }
    drop(original);
    let snapshot = std::fs::read_dir(dir.path().join("decoded-v1"))
        .unwrap()
        .flatten()
        .find(|f| f.path().extension().unwrap() == "scan")
        .unwrap();
    eprintln!(
        "cold {:?} cache bytes {}",
        start.elapsed(),
        snapshot.metadata().unwrap().len()
    );
    let start = std::time::Instant::now();
    // A cache hit does not enter the PNG scanline loop.
    active.store(2, Ordering::Relaxed);
    let restored = scanlines(&file, Some(&p), 64 << 20)?.unwrap();
    assert_eq!(expected, restored.tile(region)?);
    eprintln!("warm {:?}", start.elapsed());
    history::forget(&crate::gallery::path_key(&file));
    assert!(!snapshot.path().exists());
    Ok(())
}
