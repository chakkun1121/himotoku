use crate::{PRODUCT, Result, VERSION};
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        Graphics::Gdi::AddFontMemResourceEx,
        System::LibraryLoader::GetModuleHandleW,
        UI::{Controls::*, WindowsAndMessaging::*},
    },
    core::{HSTRING, PCWSTR},
};

const INSTALL: usize = 100;
const REMOVE: usize = 102;
const ACCEPTED: isize = 4;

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

pub fn confirm_remove() -> Result<Option<bool>> {
    let flags = show(REMOVE, false)?;
    Ok((flags & ACCEPTED != 0).then_some(flags & 1 != 0))
}

pub fn choose(auto: bool) -> Result<Option<(bool, bool)>> {
    let flags = show(INSTALL, auto)?;
    Ok((flags > 0).then_some((flags & 1 != 0, flags & 2 != 0)))
}

fn show(template: usize, auto: bool) -> Result<isize> {
    // Process-private. Dialogs run once, and silent operations never load the font.
    let font = include_bytes!("../setup.ttf");
    let mut count = 0;
    let flags = unsafe {
        let _ = AddFontMemResourceEx(
            font.as_ptr().cast(),
            font.len() as u32,
            None,
            &raw mut count,
        );
        DialogBoxParamW(
            Some(GetModuleHandleW(None)?.into()),
            PCWSTR(template as *const u16),
            None,
            Some(handle),
            LPARAM(auto as isize),
        )
    };
    if flags < 0 {
        return Err(std::io::Error::last_os_error().into());
    }
    Ok(flags)
}

unsafe extern "system" fn handle(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> isize {
    unsafe {
        match msg {
            WM_INITDIALOG => {
                let _ = SetWindowTextW(hwnd, &HSTRING::from(format!("{PRODUCT}   {VERSION}")));
                if GetDlgItem(Some(hwnd), 10).is_err() {
                    // The first tab stop and default button are both Cancel.
                    return 1;
                }
                if l.0 != 0 {
                    let _ = CheckDlgButton(hwnd, 10, BST_CHECKED);
                }
                let _ = CheckDlgButton(hwnd, 11, BST_CHECKED);
                1
            }
            WM_COMMAND if matches!(w.0 & 0xffff, 20..=22) => {
                let id = (w.0 & 0xffff) as i32 - 10;
                let selected = IsDlgButtonChecked(hwnd, id) != 0;
                let _ =
                    CheckDlgButton(hwnd, id, if selected { BST_UNCHECKED } else { BST_CHECKED });
                1
            }
            WM_COMMAND if w.0 & 0xffff == 1 => {
                let flags = if GetDlgItem(Some(hwnd), 10).is_ok() {
                    IsDlgButtonChecked(hwnd, 10) | (IsDlgButtonChecked(hwnd, 11) << 1)
                } else {
                    IsDlgButtonChecked(hwnd, 12)
                };
                let _ = EndDialog(hwnd, ACCEPTED | flags as isize);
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
