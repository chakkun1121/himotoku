// OpenJPEG only borrows this seekable reader for the duration of a single
// synchronous request. Keep the original descriptor across renames and edits.
use super::Source;
use crate::{INVALID, Result, Session, opj};
use std::{ffi::c_void, ptr, slice};
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
};

pub(super) unsafe extern "C" fn read_file(dst: *mut c_void, n: usize, user: *mut c_void) -> usize {
    if n == 0 || n > isize::MAX as usize || dst.is_null() {
        return usize::MAX;
    }
    unsafe {
        let dst = slice::from_raw_parts_mut(dst.cast::<u8>(), n);
        match (*user.cast::<File>()).read(dst) {
            Ok(k) if k > 0 => k,
            _ => usize::MAX,
        }
    }
}
pub(super) unsafe extern "C" fn seek_file(offset: i64, user: *mut c_void) -> i32 {
    if offset < 0 {
        return 0;
    }
    unsafe {
        (*user.cast::<File>())
            .seek(SeekFrom::Start(offset as u64))
            .is_ok() as i32
    }
}
pub(super) unsafe extern "C" fn skip_file(delta: i64, user: *mut c_void) -> i64 {
    unsafe {
        (*user.cast::<File>())
            .seek(SeekFrom::Current(delta))
            .map(|_| delta)
            .unwrap_or(-1)
    }
}

#[cfg(not(target_os = "android"))]
pub(super) unsafe extern "C" fn write_file(src: *mut c_void, n: usize, user: *mut c_void) -> usize {
    use std::io::Write;
    if n == 0 {
        return 0;
    }
    if n > isize::MAX as usize || src.is_null() {
        return usize::MAX;
    }
    unsafe {
        let data = slice::from_raw_parts(src.cast::<u8>(), n);
        if (*user.cast::<File>()).write_all(data).is_err() {
            usize::MAX
        } else {
            n
        }
    }
}

impl Source {
    pub(super) unsafe fn session(&mut self, reduce: u32) -> Result<Session> {
        let len = self.file.metadata().map_err(|_| INVALID)?.len();
        self.file.rewind().map_err(|_| INVALID)?;
        unsafe {
            let mut s = Session::create(true, self.kind)?;
            opj::opj_stream_set_user_data(s.stream, ptr::from_mut(&mut self.file).cast(), None);
            opj::opj_stream_set_user_data_length(s.stream, len);
            opj::opj_stream_set_read_function(s.stream, Some(read_file));
            opj::opj_stream_set_skip_function(s.stream, Some(skip_file));
            opj::opj_stream_set_seek_function(s.stream, Some(seek_file));
            s.read_header(reduce)?;
            let img = &*s.image;
            if img.x1 > i32::MAX as u32 || img.y1 > i32::MAX as u32 {
                return Err(INVALID);
            }
            Ok(s)
        }
    }
}
