use super::*;

#[cfg(desktop)]
#[test]
fn duplicate_paths_share_until_last_reference_expires() -> io::Result<()> {
    let tmp = tempfile::tempdir()?;
    let dir = tmp.path();
    let a = dir.join("first.png");
    let b = dir.join("alias.png");
    fs::write(&a, b"abc")?;
    fs::copy(&a, &b)?;
    let id = identify(dir, &a).unwrap();
    assert_eq!(
        id,
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    let scan = dir.join(format!("{id}.scan"));
    fs::write(&scan, b"stored")?;
    assert_eq!(identify(dir, &b).unwrap(), id);
    fs::write(&a, b"new bytes")?;
    assert_ne!(identify(dir, &a).unwrap(), id);
    assert!(scan.exists());
    for name in ["third", "fourth"] {
        let file = dir.join(name);
        fs::write(&file, name)?;
        identify(dir, &file).unwrap();
    }
    assert_eq!(records(dir).len(), 3);
    assert!(!scan.exists());
    update(dir, &[])?;
    assert!(records(dir).is_empty());
    assert_eq!(fs::read(b)?, b"abc");
    Ok(())
}
#[test]
fn eviction_prefers_old_entries_and_never_removes_other_files() -> io::Result<()> {
    let temp = tempfile::tempdir()?;
    let dir = temp.path();
    for (name, age) in [
        ("new.scan", 1),
        ("old.scan", 100),
        ("source.png", 150),
        ("live.part", 200),
    ] {
        let f = File::create(dir.join(name))?;
        f.set_len(1024)?;
        f.set_modified(SystemTime::now() - std::time::Duration::from_secs(age))?;
    }
    assert!(clean_with_space(dir, 0, 2048 * MIB - 1024)?);
    assert!(!dir.join("old.scan").exists());
    assert!(dir.join("new.scan").exists());
    assert!(clean_with_space(dir, 0, 0)?);
    assert!(!dir.join("new.scan").exists());
    assert!(dir.join("source.png").exists());
    assert!(dir.join("live.part").exists());
    assert!(!clean_with_space(dir, 1, 0)?);
    assert_eq!(limit(1024 * 1024 * MIB, 0), 16384 * MIB);
    Ok(())
}
