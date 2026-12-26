use super::*;

#[test]
fn legacy_history_survives_more_than_twelve_opens() {
    let config = tempfile::tempdir().unwrap();
    let first = config.path().join("最初.jpg");
    fs::write(
        config.path().join("recent.json"),
        serde_json::to_vec(&[&first]).unwrap(),
    )
    .unwrap();
    let dir = migrate_recent(config.path()).unwrap();
    for i in 0..30 {
        store_path(&dir, &config.path().join(format!("{i}.jpg"))).unwrap();
    }
    let key = store_path(&dir, &first).unwrap();
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 31);
    let file = recent_entry(&dir, &key).unwrap();
    assert_eq!(
        serde_json::from_slice::<PathBuf>(&fs::read(file).unwrap()).unwrap(),
        first
    );
    assert!(recent_entry(&dir, "../recent").is_err());
    assert!(!config.path().join("recent.json").exists());
}

#[cfg(target_os = "macos")]
#[test]
fn finder_delivers_launch_file_before_webview_start() {
    let gallery = Gallery::default();
    let file = PathBuf::from("/tmp/絵 1.png");
    gallery.finder.lock().unwrap().pending = Some(file.clone());
    assert_eq!(launch_paths(&gallery).unwrap(), vec![file]);
    let finder = gallery.finder.lock().unwrap();
    assert!(finder.ready && finder.pending.is_none());
}

#[test]
fn indexes_only_sibling_images_and_preserves_selection() -> std::io::Result<()> {
    let folder = std::env::temp_dir().join(format!("himotoku-test-{}", std::process::id()));
    fs::create_dir(&folder)?;
    let selected = folder.join("絵 2.jpeg");
    fs::write(&selected, [])?;
    fs::write(folder.join("1.PNG"), [])?;
    fs::write(folder.join("note.txt"), [])?;
    fs::create_dir(folder.join("subfolder.jpg"))?;
    let paths = siblings(selected.clone());
    assert_eq!(paths, [selected, folder.join("1.PNG")]);
    fs::remove_dir_all(folder)
}
