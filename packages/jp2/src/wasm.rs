// One operation per worker. The buffers are released with the instance.
use super::*;
use std::cell::RefCell;
thread_local! {
    static DATA: RefCell<Vec<u8>> = const {RefCell::new(Vec::new())};
    static SIZE: RefCell<[u32;2]> = const {RefCell::new([0;2])};
}
#[unsafe(no_mangle)]
pub extern "C" fn allocate(len: usize) -> *mut u8 {
    DATA.with_borrow_mut(|v| {
        *v = bytes(len).unwrap();
        v.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn dimensions() -> *const u32 {
    SIZE.with_borrow(|s| s.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const u8 {
    DATA.with_borrow(|v| v.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn convert(width: u32, height: u32, quality: u8, budget: usize, raw: bool) -> usize {
    DATA.with_borrow_mut(|v| {
        let result = if width == 0 {
            decode(v, budget).map(|img| {
                SIZE.set([img.width, img.height]);
                img.rgba
            })
        } else {
            encode(
                v,
                width,
                height,
                (quality != 0).then_some(quality),
                raw,
                budget,
            )
        };
        match result {
            Ok(data) => {
                *v = data;
                v.len()
            }
            Err(error) => {
                *v = error.as_bytes().to_vec();
                0
            }
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn length() -> usize {
    DATA.with_borrow(Vec::len)
}
