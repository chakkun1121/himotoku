use crate::{PRODUCT, Result, VERSION};
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        System::LibraryLoader::GetModuleHandleW,
        UI::{Controls::*, WindowsAndMessaging::*},
    },
    core::{HSTRING, PCWSTR, w},
};

pub fn error(message: &str) {
    unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(message),
            &HSTRING::from(PRODUCT),
            MB_ICONERROR,
        );
    }
}

pub fn confirm_remove() -> bool {
    unsafe {
        MessageBoxW(
            None,
            w!("アプリを削除しますか？ 設定と履歴は残ります。"),
            &HSTRING::from(PRODUCT),
            MB_YESNO | MB_DEFBUTTON2,
        ) == IDYES
    }
}

unsafe extern "system" fn handle(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> isize {
    unsafe {
        match msg {
            WM_INITDIALOG => {
                let _ = SetWindowTextW(hwnd, &HSTRING::from(format!("{PRODUCT}   {VERSION}")));
                if l.0 != 0 {
                    let _ = CheckDlgButton(hwnd, 10, BST_CHECKED);
                }
                let _ = CheckDlgButton(hwnd, 11, BST_CHECKED);
                1
            }
            WM_COMMAND if matches!(w.0 & 0xffff, 20 | 21) => {
                let id = (w.0 & 0xffff) as i32 - 10;
                let selected = IsDlgButtonChecked(hwnd, id) != 0;
                let _ =
                    CheckDlgButton(hwnd, id, if selected { BST_UNCHECKED } else { BST_CHECKED });
                1
            }
            WM_COMMAND if w.0 & 0xffff == 1 => {
                let flags = 4 | IsDlgButtonChecked(hwnd, 10) | (IsDlgButtonChecked(hwnd, 11) << 1);
                let _ = EndDialog(hwnd, flags as isize);
                1
            }
            WM_COMMAND if w.0 & 0xffff == 2 => {
                let _ = EndDialog(hwnd, 0);
                1
            }
            _ => 0,
        }
    }
}
pub fn choose(auto: bool) -> Result<Option<(bool, bool)>> {
    let flags = unsafe {
        DialogBoxParamW(
            Some(GetModuleHandleW(None)?.into()),
            PCWSTR(100 as *const u16),
            None,
            Some(handle),
            LPARAM(auto as isize),
        )
    };
    if flags < 0 {
        return Err(std::io::Error::last_os_error().into());
    }
    Ok((flags > 0).then_some((flags & 1 != 0, flags & 2 != 0)))
}
