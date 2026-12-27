use crate::{PRODUCT, Result, VERSION};
use std::{
    io,
    path::{Path, PathBuf},
};
use winreg::{RegKey, enums::*};
pub const ARP: &str = concat!(
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\",
    env!("productName")
);
pub fn location() -> Result<Option<PathBuf>> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    match user
        .open_subkey(ARP)
        .and_then(|k| k.get_value::<String, _>("InstallLocation"))
    {
        Ok(dir) => Ok(Some(PathBuf::from(dir.trim_matches('"')))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}
pub fn previous() -> Option<semver::Version> {
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey(ARP).ok()?;
    key.get_value::<String, _>("DisplayVersion")
        .ok()?
        .parse()
        .ok()
}
pub fn register(user: &RegKey, root: &Path, path: &str) -> Result<()> {
    let arp = user.create_subkey(ARP)?.0;
    let uninstaller = format!(r#""{}""#, root.join("uninstall.exe").display());
    arp.set_value("DisplayName", &PRODUCT)?;
    arp.set_value("DisplayVersion", &VERSION)?;
    arp.set_value("Publisher", &"himotoku")?;
    arp.set_value("DisplayIcon", &format!(r#""{path}""#))?;
    arp.set_value("InstallLocation", &root.as_os_str())?;
    arp.set_value("UninstallString", &uninstaller)?;
    Ok(())
}
