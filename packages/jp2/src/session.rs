use crate::{INVALID, Image, LIMIT, Result, opj, pixels::unpack};
use std::ptr;

pub(crate) struct Session {
    pub(crate) stream: *mut opj::opj_stream_t,
    pub(crate) codec: *mut opj::opj_codec_t,
    pub(crate) image: *mut opj::opj_image_t,
}
impl Drop for Session {
    fn drop(&mut self) {
        unsafe {
            if !self.codec.is_null() {
                opj::opj_destroy_codec(self.codec)
            }
            if !self.image.is_null() {
                opj::opj_image_destroy(self.image)
            }
            if !self.stream.is_null() {
                opj::opj_stream_destroy(self.stream)
            }
        }
    }
}
impl Session {
    pub(crate) unsafe fn create(input: bool, kind: opj::CODEC_FORMAT) -> Result<Self> {
        unsafe {
            let s = Self {
                stream: opj::opj_stream_default_create(input as i32),
                codec: if input {
                    opj::opj_create_decompress(kind)
                } else {
                    opj::opj_create_compress(kind)
                },
                image: ptr::null_mut(),
            };
            if s.codec.is_null() || s.stream.is_null() {
                return Err(LIMIT);
            }
            Ok(s)
        }
    }

    pub(crate) unsafe fn read_header(&mut self, reduce: u32) -> Result<()> {
        unsafe {
            let mut params = std::mem::zeroed();
            opj::opj_set_default_decoder_parameters(&mut params);
            params.cp_reduce = reduce;
            if opj::opj_setup_decoder(self.codec, &mut params) == 0
                || opj::opj_read_header(self.stream, self.codec, &mut self.image) == 0
                || self.image.is_null()
            {
                return Err(INVALID);
            }
            let img = &*self.image;
            if img.x1 <= img.x0 || img.y1 <= img.y0 || !(1..=4).contains(&img.numcomps) {
                return Err(INVALID);
            }
            Ok(())
        }
    }

    pub(crate) unsafe fn decode(&self, width: u32, height: u32) -> Result<Image> {
        unsafe {
            if opj::opj_decode(self.codec, self.stream, self.image) == 0
                || opj::opj_end_decompress(self.codec, self.stream) == 0
            {
                return Err(INVALID);
            }
            unpack(&*self.image, width, height)
        }
    }
}
