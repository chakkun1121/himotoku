use super::*;
use tiff::encoder::{Compression, TiffEncoder, colortype};

#[test]
fn wide_uncompressed_strip_reads_only_requested_rows() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("large.tif");
    let (w, h) = (4096u32, 2100u32);
    let mut pixels = vec![0; (w * h * 3) as usize];
    let end = pixels.len();
    pixels[end - 3..].copy_from_slice(&[23, 47, 83]);
    let mut enc = TiffEncoder::new(File::create(&path).unwrap()).unwrap();
    let mut image = enc.new_image::<colortype::RGB8>(w, h).unwrap();
    image.rows_per_strip(h).unwrap();
    image.write_data(&pixels).unwrap();
    drop(enc);
    let mut view = TiffView::open(&path).unwrap().unwrap();
    assert!(view.slots.is_empty());
    assert!(matches!(view.source, Source::Raw { .. }));
    assert_eq!(view.pixel(w - 1, h - 1).unwrap(), Rgba([23, 47, 83, 255]));
    assert_eq!(view.slots.len(), 1);
    assert!(view.ch < h);
    view.trim();
    assert!(view.slots.is_empty());
    assert_eq!(view.pixel(0, 0).unwrap(), Rgba([0, 0, 0, 255]));
}

#[test]
fn lzw_strips_match_full_decode_including_short_last_strip() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("test.tif");
    let mut enc = TiffEncoder::new(File::create(&path).unwrap())
        .unwrap()
        .with_compression(Compression::Lzw);
    let mut image = enc.new_image::<colortype::Gray16>(9, 13).unwrap();
    image.rows_per_strip(5).unwrap();
    image
        .write_data(&(0..117).map(|n| n * 539).collect::<Vec<u16>>())
        .unwrap();
    drop(enc);
    let full = image::open(&path).unwrap().to_rgba8();
    let mut view = TiffView::open(&path).unwrap().unwrap();
    for (x, y, p) in full.enumerate_pixels() {
        assert_eq!(&view.pixel(x, y).unwrap(), p);
    }
    assert_eq!(view.slots.len(), 3);
}
