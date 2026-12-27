use crate::{EXE, PRODUCT, Result, registration, user_path};
use std::path::Path;
use winreg::{RegKey, enums::*};

pub(super) const CAP: &str = concat!(
    r"Software\chakkun1121\",
    env!("productName"),
    r"\Capabilities"
);
pub(super) const REGISTERED: &str = r"Software\RegisteredApplications";

pub fn update(root: &Path, remove: bool) -> Result<()> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    if remove {
        return crate::registry_cleanup::remove(&user, root);
    }
    let classes = user.create_subkey(r"Software\Classes")?.0;
    let registered = user.create_subkey(REGISTERED)?.0;
    let image = format!("{PRODUCT}.Image");
    let application = format!(r"Applications\{EXE}");
    let path = root.join(EXE).display().to_string();
    let command = format!(r#""{path}" "%1""#);
    let relative = r"shell\open\command";
    let extensions = env!("extensions").split_whitespace();
    let capabilities = user.create_subkey(CAP)?.0;
    capabilities.set_value("ApplicationName", &PRODUCT)?;
    capabilities.set_value("ApplicationDescription", &format!("{PRODUCT} image viewer"))?;
    registered.set_value(PRODUCT, &CAP)?;
    let protocol = classes.create_subkey(PRODUCT)?.0;
    protocol.set_value("", &format!("URL:{PRODUCT}"))?;
    protocol.set_value("URL Protocol", &"")?;
    classes
        .create_subkey(&image)?
        .0
        .set_value("", &format!("{PRODUCT} Image"))?;
    classes
        .create_subkey(format!(r"{image}\DefaultIcon"))?
        .0
        .set_value("", &format!(r#""{path}",0"#))?;
    for id in [PRODUCT, &image, &application] {
        classes
            .create_subkey(format!(r"{id}\{relative}"))?
            .0
            .set_value("", &command)?;
    }
    let types = classes
        .create_subkey(format!(r"{application}\SupportedTypes"))?
        .0;
    let associations = capabilities.create_subkey("FileAssociations")?.0;
    for ext in extensions {
        let dot = format!(".{ext}");
        classes
            .create_subkey(format!(r"{dot}\OpenWithProgids"))?
            .0
            .set_value(&image, &"")?;
        types.set_value(&dot, &"")?;
        associations.set_value(&dot, &image)?;
    }
    user_path::update(&user, root, false)?;
    registration::register(&user, root, &path)
}
