// A separate WASI instance per worker. Copy bounded slices into linear memory,
// never expose pointers provided by a caller to Rust.
mod boxes;
#[path = "../../../src-tauri/src/color.rs"]
#[allow(dead_code)]
mod color;
mod fields;
use std::cell::RefCell;
thread_local! {
    static DATA:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
    static COLOR:RefCell<color::Transform>=const{RefCell::new(color::Transform::None)};
}
#[unsafe(no_mangle)]
pub fn buffer(len: usize) -> *mut u8 {
    DATA.with_borrow_mut(|data| {
        data.resize(len, 0);
        data.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub fn output() -> *const u8 {
    DATA.with_borrow(|v| v.as_ptr())
}
#[unsafe(no_mangle)]
pub fn metadata(w: u32, h: u32) -> usize {
    DATA.with_borrow_mut(|v| {
        if w == 0 {
            *v = color::srgb()
        } else {
            let Ok(bytes) = fields::encode(&fields::read(v), w, h) else {
                return 0;
            };
            *v = bytes;
        }
        v.len()
    })
}
#[unsafe(no_mangle)]
pub fn profile() -> bool {
    DATA.with_borrow(|data| {
        let bytes = if data.get(4..8) == Some(b"jP  ") {
            let Some(p) = boxes::profile(data) else {
                return true;
            };
            p
        } else {
            data
        };
        let Ok(t) = color::Transform::new(Some(bytes), 4, 8) else {
            return false;
        };
        COLOR.set(t);
        true
    })
}
#[unsafe(no_mangle)]
pub fn convert() -> bool {
    COLOR.with_borrow(|t| DATA.with_borrow_mut(|v| t.bytes(v).is_ok()))
}
