use super::*;
#[cfg(all(test, desktop))]
#[test]
fn desktop_jxl_round_trip() {
    let dir = tempfile::tempdir().unwrap();
    let Some(Pixels::Memory(original)) = decode_with_budget(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../tests/fixtures/green.jxl")
            .as_path(),
        u64::MAX,
    )
    .unwrap() else {
        panic!()
    };
    let path = dir.path().join("roundtrip.jxl");
    std::fs::write(&path, encode(original.clone(), 0, &[]).unwrap()).unwrap();
    assert_eq!(size(&path).unwrap(), Some((64, 32)));
    for budget in [u64::MAX, 128 << 20] {
        let result = decode_with_budget(&path, budget).unwrap().unwrap();
        use image::GenericImageView;
        result
            .read(|v| {
                for (x, y, p) in original.pixels() {
                    assert_eq!(v.get_pixel(x, y), p);
                }
            })
            .unwrap();
    }
}

#[test]
fn decode_accounts_for_sample_depth_and_overflow() {
    use image::ColorType;
    assert_eq!(decode_bytes(4000, 3000, ColorType::Rgb8), 384000000);
    assert_eq!(decode_bytes(4000, 3000, ColorType::Rgba16), 576000000);
    assert_eq!(decode_bytes(u32::MAX, u32::MAX, ColorType::Rgb8), u64::MAX);
}

#[test]
fn mapped_matches_decoder_and_releases_on_error() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/green.jxl");
    let decoder = open(&path).unwrap().unwrap();
    assert!(Mapped::decode(decoder, 0).is_err());
    let mapped = Mapped::decode(open(&path).unwrap().unwrap(), 128 << 20).unwrap();
    let expected = DynamicImage::from_decoder(open(&path).unwrap().unwrap())
        .unwrap()
        .to_rgba8();
    for (x, y, p) in expected.enumerate_pixels() {
        assert_eq!(mapped.pixel(x, y), *p);
    }
    assert_eq!(mapped.small.get_pixel(0, 0), expected.get_pixel(0, 0));
}

#[test]
fn large_scroll_uses_mapped_output() {
    let path = std::env::var_os("HIMOTOKU_JXL_SCAN")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| {
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../tests/fixtures/large-green.jxl")
        });
    let frame = open(&path).unwrap().unwrap();
    let (w, h) = frame.dimensions();
    let budget = decode_bytes(w, h, frame.color_type())
        .saturating_sub(1)
        .min(1167 << 20);
    let Some(Pixels::Mapped(image)) = decode_with_budget(path.as_ref(), budget).unwrap() else {
        panic!()
    };
    let (w, h) = image.size;
    for (x, y) in [(0, 0), (w / 2, h / 2), (w - 1, h - 1)] {
        assert_eq!(image.pixel(x, y).0, [0, 180, 0, 255]);
    }
}

#[test]
fn parallel_matches_serial_adapter() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/large-green.jxl");
    let mut reference =
        jxl_image_rs_integration::JxlDecoder::new(File::open(&path).unwrap()).unwrap();
    let mut frame = open(&path).unwrap().unwrap();
    frame.workers = workers::Workers(3);
    assert_eq!(
        frame.icc_profile().unwrap(),
        reference.icc_profile().unwrap()
    );
    let expected = DynamicImage::from_decoder(reference).unwrap();
    let actual = DynamicImage::from_decoder(frame).unwrap();
    assert_eq!(actual.as_bytes(), expected.as_bytes());
}
