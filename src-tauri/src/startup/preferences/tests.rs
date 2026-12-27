use super::*;
use std::{fs, path::Path};
#[test]
fn migrate_once_and_preserve_other_settings() {
    let root = tempfile::tempdir().unwrap();
    let save = |key: &str, value: &str, migrate| {
        config(
            root.path(),
            Settings::from([(key.into(), value.into())]),
            migrate,
        )
    };
    save("progress", "0", true).unwrap();
    save("print", "98", false).unwrap();
    let data = save("progress", "1", true).unwrap();
    assert_eq!(data["progress"], "0");
    assert_eq!(data["print"], "98");
    assert_eq!(save("progress", "1", false).unwrap()["progress"], "1");
    let path = root.path().join("settings.json");
    fs::write(&path, "oops").unwrap();
    assert!(save("print", "100", false).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(), "oops");
}

#[test]
fn copy_only_json_between_three_desktops() {
    let root = tempfile::tempdir().unwrap();
    let [a, b, c] = ["windows", "mac", "linux"].map(|os| root.path().join(os));
    for dir in [&a, &b, &c] {
        fs::create_dir_all(dir).unwrap()
    }
    fs::write(a.join("manual-updates"), "").unwrap();
    assert!(flag(&a, "manual-updates", None).unwrap());
    assert!(!a.join("manual-updates").exists());
    config(
        &a,
        Settings::from([("himotoku:minimap".into(), "1".into())]),
        false,
    )
    .unwrap();
    let copy = |from: &Path, to: &Path| {
        fs::copy(from.join("settings.json"), to.join("settings.json")).unwrap()
    };
    copy(&a, &b);
    config(
        &b,
        Settings::from([("himotoku.print.correction".into(), "98".into())]),
        false,
    )
    .unwrap();
    copy(&b, &c);
    fs::write(c.join("software-rendering"), "").unwrap();
    assert!(flag(&c, "software-rendering", None).unwrap());
    copy(&c, &a);
    let got = config(&a, Settings::new(), true).unwrap();
    assert_eq!(got["himotoku:minimap"], "1");
    assert_eq!(got["himotoku.print.correction"], "98");
    assert_eq!(got["software-rendering"], "1");
    assert!(flag(&a, "manual-updates", None).unwrap());
}
