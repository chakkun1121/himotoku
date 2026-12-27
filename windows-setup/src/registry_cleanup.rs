use crate::registry::{CAP, REGISTERED};
use crate::{EXE, PRODUCT, Result, registration::ARP, user_path};
use std::{io, path::Path};
use winreg::{RegKey, enums::*};

fn missing_ok(result: io::Result<()>) -> io::Result<()> {
    match result {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        other => other,
    }
}
fn prune(user: &RegKey, path: &str) -> io::Result<()> {
    missing_ok((|| {
        let info = user.open_subkey(path)?.query_info()?;
        if info.sub_keys == 0 && info.values == 0 {
            user.delete_subkey(path)?;
        }
        Ok(())
    })())
}

fn legacy(user: &RegKey, root: &Path) -> Result<()> {
    let name = format!(r"Software\himotoku\{PRODUCT}");
    if let Ok(key) = user.open_subkey_with_flags(&name, KEY_READ | KEY_WRITE) {
        if key
            .get_value::<String, _>("")
            .is_ok_and(|s| Path::new(s.trim_matches('"')) == root)
        {
            key.delete_value("")?;
            missing_ok(key.delete_value("Installer Language"))?;
        }
        drop(key);
        prune(user, &name)?;
        prune(user, r"Software\himotoku")?;
    }
    Ok(())
}

pub fn remove(user: &RegKey, root: &Path) -> Result<()> {
    let classes = user.open_subkey_with_flags(r"Software\Classes", KEY_READ | KEY_WRITE)?;
    let image = format!("{PRODUCT}.Image");
    let command = format!(r#""{}" "%1""#, root.join(EXE).display());
    for ext in env!("extensions").split_whitespace() {
        let key = format!(r".{ext}\OpenWithProgids");
        let deleted = classes
            .open_subkey_with_flags(&key, KEY_WRITE)
            .and_then(|k| k.delete_value(&image));
        if deleted.is_ok() {
            prune(&classes, &key)?;
            prune(&classes, &format!(".{ext}"))?;
        } else {
            missing_ok(deleted)?;
        }
    }
    for id in [PRODUCT, &image, &format!(r"Applications\{EXE}")] {
        let value = classes
            .open_subkey(format!(r"{id}\shell\open\command"))
            .and_then(|k| k.get_value::<String, _>(""));
        if value.is_ok_and(|v| v == command) {
            classes.delete_subkey_all(id)?;
        }
    }
    prune(&classes, "Applications")?;
    if let Ok(key) = user.open_subkey_with_flags(REGISTERED, KEY_READ | KEY_WRITE) {
        if key.get_value::<String, _>(PRODUCT).is_ok_and(|s| s == CAP) {
            key.delete_value(PRODUCT)?;
        }
    }
    missing_ok(user.delete_subkey_all(CAP))?;
    user_path::update(user, root, true)?;
    prune(user, &format!(r"Software\chakkun1121\{PRODUCT}"))?;
    prune(user, r"Software\chakkun1121")?;
    legacy(user, root)?;
    missing_ok(user.delete_subkey_all(ARP))?;
    Ok(())
}
