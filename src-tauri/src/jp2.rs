use crate::memory::Memory;
use std::{
    io::{BufRead, Read},
    path::Path,
};

// OpenJPEG needs space for component planes, wavelet transforms and the
// returned RGBA pixels at the same time. Reject the job before decoding.
pub(crate) fn budget() -> usize {
    let m = Memory::current();
    if cfg!(target_os = "android") {
        m.available
            .saturating_sub(m.reserve + 128 * 1024 * 1024)
            .min(256 << 20)
    } else {
        m.budget(0)
    }
}
fn load(path: &Path, header: bool) -> Result<Option<himotoku_jp2::Image>, String> {
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let len = file.metadata().map_err(|e| e.to_string())?.len();
    let mut read = std::io::BufReader::new(file);
    if !himotoku_jp2::matches(read.fill_buf().map_err(|e| e.to_string())?) {
        return Ok(None);
    }
    let limit = budget();
    if len > limit as u64 / 2 {
        return Err("JPEG 2000 の読み込みに必要なメモリが足りません".into());
    }
    let mut bytes = Vec::new();
    bytes
        .try_reserve_exact(len as usize)
        .map_err(|_| "JPEG 2000 のメモリ不足")?;
    read.take(len)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    let img = himotoku_jp2::decode(&bytes, if header { 0 } else { limit - bytes.len() })?;
    Ok(Some(img))
}
#[cfg(desktop)]
pub(crate) fn size(path: &Path) -> Result<Option<(u32, u32)>, String> {
    Ok(load(path, true)?.map(|i| (i.width, i.height)))
}
pub(crate) fn decode(path: &Path) -> Result<Option<image::DynamicImage>, String> {
    let Some(i) = load(path, false)? else {
        return Ok(None);
    };
    let pixels = image::RgbaImage::from_raw(i.width, i.height, i.rgba)
        .ok_or("JPEG 2000 の寸法が不正です")?;
    Ok(Some(image::DynamicImage::ImageRgba8(pixels)))
}

#[cfg(test)]
mod tests {
    use himotoku_jp2::{decode, encode};

    #[test]
    fn jp2_and_codestream_round_trip_and_limits() {
        let pixels = [32, 192, 64, 255, 254, 77, 0, 128, 3, 1, 4, 0];
        for raw in [true, false] {
            let encoded = encode(&pixels, 3, 1, None, raw, 1 << 20).unwrap();
            let header = decode(&encoded, 0).unwrap();
            assert_eq!((header.width, header.height), (3, 1));
            assert!(header.rgba.is_empty());
            assert!(decode(&encoded, 1).is_err());
            assert!(decode(&encoded[..12], 1 << 20).is_err());
            assert_eq!(decode(&encoded, 1 << 20).unwrap().rgba, pixels);
            for quality in [0, 101] {
                assert!(encode(&pixels, 3, 1, Some(quality), raw, 1 << 20).is_err());
            }
        }
    }
}
