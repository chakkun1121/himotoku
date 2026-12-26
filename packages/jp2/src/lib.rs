// One OpenJPEG backend for native builds and the isolated browser worker.
mod buffer;
mod decoder;
mod encoder;
#[cfg(not(target_arch = "wasm32"))]
pub mod native;
mod pixels;
mod session;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use decoder::decode;
pub use encoder::encode;
use openjpeg_sys as opj;
use session::Session;

type Result<T> = std::result::Result<T, &'static str>;
const INVALID: &str = "JPEG 2000 のデータが不正か、未対応の形式です";
const LIMIT: &str = "JPEG 2000 の処理に必要なメモリが足りません";

pub fn matches(data: &[u8]) -> bool {
    data.starts_with(b"\0\0\0\x0cjP  \r\n\x87\n") || data.starts_with(&[0xff, 0x4f, 0xff, 0x51])
}

fn format(raw: bool) -> opj::CODEC_FORMAT {
    if raw {
        opj::CODEC_FORMAT::OPJ_CODEC_J2K
    } else {
        opj::CODEC_FORMAT::OPJ_CODEC_JP2
    }
}

fn bytes(n: usize) -> Result<Vec<u8>> {
    let mut v = Vec::new();
    v.try_reserve_exact(n).map_err(|_| LIMIT)?;
    v.resize(n, 0);
    Ok(v)
}

pub struct Image {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}
