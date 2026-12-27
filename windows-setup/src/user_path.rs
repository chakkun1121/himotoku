use crate::Result;
use std::{io, path::Path};
use winreg::{
    RegKey,
    enums::*,
    types::{FromRegValue, ToRegValue},
};
const OWNER: &str = concat!(r"Software\chakkun1121\", env!("productName"));

pub fn update(user: &RegKey, root: &Path, remove: bool) -> Result<()> {
    let key = user.create_subkey("Environment")?.0;
    let owner = user.create_subkey(OWNER)?.0;
    let dir = root.to_str().ok_or("Invalid path")?;
    let (old, kind) = match key.get_raw_value("Path") {
        Ok(raw) if matches!(raw.vtype, REG_SZ | REG_EXPAND_SZ) => {
            (String::from_reg_value(&raw)?, raw.vtype)
        }
        Ok(_) => return Err("Unsupported PATH type".into()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => (String::new(), REG_EXPAND_SZ),
        Err(e) => return Err(e.into()),
    };
    let mut parts: Vec<_> = old.split(';').collect();
    let new = if remove {
        if owner.get_value::<String, _>("AddedPath").ok().as_deref() != Some(dir) {
            return Ok(());
        }
        if let Some(i) = parts.iter().rposition(|p| *p == dir) {
            parts.remove(i);
        }
        parts.join(";")
    } else {
        if parts.iter().any(|p| {
            p.trim_matches('"')
                .trim_end_matches('\\')
                .eq_ignore_ascii_case(dir)
        }) {
            return Ok(());
        }
        if old.is_empty() {
            dir.to_owned()
        } else {
            format!("{old};{dir}")
        }
    };
    if new != old {
        if new.is_empty() {
            key.delete_value("Path")?
        } else {
            let mut raw = new.to_reg_value();
            raw.vtype = kind;
            key.set_raw_value("Path", &raw)?;
        }
    }
    if remove {
        owner.delete_value("AddedPath")?
    } else {
        owner.set_value("AddedPath", &dir)?
    }
    Ok(())
}
