use crate::{EXE, PRODUCT, Result};
use std::{
    fs,
    path::{Path, PathBuf},
};
use windows::{
    Win32::{
        Foundation::{LPARAM, WPARAM},
        System::Com::*,
        UI::{Shell::*, WindowsAndMessaging::*},
    },
    core::{GUID, HSTRING, Interface, w},
};

pub fn folder(id: &GUID) -> Result<PathBuf> {
    unsafe {
        let raw = SHGetKnownFolderPath(id, KF_FLAG_CREATE, None)?;
        let path = raw.to_string();
        CoTaskMemFree(Some(raw.as_ptr().cast()));
        Ok(path?.into())
    }
}

pub fn local() -> Result<PathBuf> {
    Ok(folder(&FOLDERID_LocalAppData)?.join(PRODUCT))
}

pub fn update(root: &Path, remove: bool) -> Result<()> {
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
    }
    let result = shortcuts(root, remove);
    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(w!("Environment").as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            None,
        );
        CoUninitialize();
    }
    result
}

fn shortcuts(root: &Path, remove: bool) -> Result<()> {
    for id in [FOLDERID_Desktop, FOLDERID_Programs] {
        let path = folder(&id)?.join(format!("{PRODUCT}.lnk"));
        if remove {
            if path.exists() {
                fs::remove_file(path)?;
            }
        } else {
            unsafe {
                let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
                link.SetPath(&HSTRING::from(root.join(EXE).as_os_str()))?;
                link.SetWorkingDirectory(&HSTRING::from(root.as_os_str()))?;
                let file: IPersistFile = link.cast()?;
                file.Save(&HSTRING::from(path.as_os_str()), true)?;
            }
        }
    }
    Ok(())
}
