use super::{FLAGS, flags, setting};

#[test]
fn remembers_choice_across_launches_and_separates_channels() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("beta");
    assert!(!setting(path.clone(), None).unwrap());
    assert!(setting(path.clone(), Some(true)).unwrap());
    assert!(setting(path.clone(), None).unwrap());
    assert!(!setting(root.path().join("stable"), None).unwrap());
    assert!(!setting(path.clone(), Some(false)).unwrap());
    assert!(!setting(path, None).unwrap());
}

#[test]
fn recovery_can_repeat_and_reports_storage_failure() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().to_path_buf();
    for _ in 0..2 {
        assert!(setting(path.clone(), Some(true)).unwrap());
    }
    assert_eq!(flags(setting(path.clone(), None).unwrap(), false), FLAGS);
    // A file blocking the config directory must not be reported as a successful save.
    assert!(setting(path.join("settings.json"), Some(true)).is_err());
}

#[test]
fn software_uses_all_flags_and_automatic_mode_keeps_memory_fallback() {
    assert_eq!(flags(true, false), FLAGS);
    assert_eq!(flags(true, true), FLAGS);
    assert_eq!(flags(false, true), ["WEBKIT_DISABLE_DMABUF_RENDERER"]);
    assert!(flags(false, false).is_empty());
}
