use std::{os::windows::ffi::OsStrExt, path::Path, ptr::null_mut};
use windows_sys::Win32::{
    System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize},
    UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
};

pub(super) fn root() -> Result<std::path::PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe.parent().ok_or("インストール先が見つかりません")?;
    let root = dir.parent().ok_or("インストール先が見つかりません")?;
    if dir.file_name()
        != Some(std::ffi::OsStr::new(concat!(
            "v",
            env!("CARGO_PKG_VERSION")
        )))
        || !root
            .join(exe.file_name().ok_or("Invalid application")?)
            .is_file()
        || !root.join("uninstall.exe").is_file()
    {
        return Err("ポータブル版です".into());
    }
    Ok(root.to_owned())
}

pub(super) fn run(setup: &Path) -> Result<(), String> {
    let dir = root()?;
    let args = "/S /UPDATE /HIMO /R";
    let params: Vec<u16> = args
        .encode_utf16()
        .chain(" /D=".encode_utf16())
        .chain(dir.as_os_str().encode_wide())
        .chain([0])
        .collect();
    let file: Vec<u16> = setup.as_os_str().encode_wide().chain([0]).collect();
    // SAFETY: valid NUL-terminated absolute path, fixed NSIS switches. Balance COM
    // only when this worker successfully initialized it.
    unsafe {
        let hr = CoInitializeEx(null_mut(), COINIT_APARTMENTTHREADED as u32);
        if hr < 0 {
            return Err("Windows の初期化に失敗しました".into());
        }
        let result = ShellExecuteW(
            null_mut(),
            null_mut(),
            file.as_ptr(),
            params.as_ptr(),
            null_mut(),
            SW_SHOWNORMAL,
        );
        CoUninitialize();
        if result as isize <= 32 {
            return Err("インストーラーを起動できませんでした".into());
        }
    }
    Ok(())
}
