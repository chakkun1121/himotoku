use crate::{Result, Session, opj};
use std::{ffi::c_void, ptr};

// The callbacks borrow a fixed input or output buffer only while OpenJPEG
// runs synchronously. Never seek or copy beyond it, even on a corrupt stream.
pub(crate) struct Buffer {
    bytes: *mut u8,
    len: usize,
    pos: usize,
    pub(crate) used: usize,
}
unsafe extern "C" fn read(dst: *mut c_void, n: usize, user: *mut c_void) -> usize {
    unsafe {
        let b = &mut *user.cast::<Buffer>();
        let count = n.min(b.len - b.pos);
        if count == 0 {
            return usize::MAX;
        }
        ptr::copy_nonoverlapping(b.bytes.add(b.pos), dst.cast(), count);
        b.pos += count;
        count
    }
}
unsafe extern "C" fn write(src: *mut c_void, n: usize, user: *mut c_void) -> usize {
    unsafe {
        let b = &mut *user.cast::<Buffer>();
        if n > b.len - b.pos {
            return usize::MAX;
        }
        ptr::copy_nonoverlapping(src.cast(), b.bytes.add(b.pos), n);
        b.pos += n;
        b.used = b.used.max(b.pos);
        n
    }
}
unsafe extern "C" fn seek(offset: i64, user: *mut c_void) -> i32 {
    unsafe {
        let b = &mut *user.cast::<Buffer>();
        if offset < 0 || offset as u64 > b.len as u64 {
            return 0;
        }
        b.pos = offset as usize;
        1
    }
}
unsafe extern "C" fn skip(delta: i64, user: *mut c_void) -> i64 {
    unsafe {
        let pos = (*user.cast::<Buffer>()).pos;
        if seek((pos as i64).saturating_add(delta), user) == 0 {
            -1
        } else {
            delta
        }
    }
}

impl Buffer {
    pub(crate) fn new(bytes: *mut u8, len: usize) -> Self {
        Self {
            bytes,
            len,
            pos: 0,
            used: 0,
        }
    }
}

impl Session {
    // The caller must keep the buffer and its backing bytes alive until drop.
    pub(crate) unsafe fn new(b: &mut Buffer, input: bool, kind: opj::CODEC_FORMAT) -> Result<Self> {
        unsafe {
            let s = Self::create(input, kind)?;
            opj::opj_stream_set_user_data(s.stream, ptr::from_mut(b).cast(), None);
            opj::opj_stream_set_user_data_length(s.stream, b.len as u64);
            if input {
                opj::opj_stream_set_read_function(s.stream, Some(read))
            } else {
                opj::opj_stream_set_write_function(s.stream, Some(write))
            }
            opj::opj_stream_set_seek_function(s.stream, Some(seek));
            opj::opj_stream_set_skip_function(s.stream, Some(skip));
            Ok(s)
        }
    }
}
