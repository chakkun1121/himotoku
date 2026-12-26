use super::*;

#[test]
fn oversized_png_starts_spilling_before_memory_pressure() {
    let mib = 1usize << 20;
    assert!(scan_budget(2048 * mib, 1024 * mib) <= 128 * mib);
    assert_eq!(scan_budget(2048 * mib, 3072 * mib), 3072 * mib);
    assert_eq!(scan_budget(2048 * mib, 0), 0);
    assert_eq!(scan_budget(128 * mib, 200 * mib), 200 * mib);
}
#[test]
fn compressed_png_matches_memory_at_every_pixel() -> Result<(), String> {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("scan.png");
    let rgba = image::RgbaImage::from_fn(257, 11, |x, y| {
        image::Rgba([x as u8, y as u8, 127, (x + y) as u8])
    });
    let rgb = DynamicImage::ImageRgba8(rgba.clone()).to_rgb8();
    for input in [DynamicImage::ImageRgb8(rgb), DynamicImage::ImageRgba8(rgba)] {
        input.save(&path).unwrap();
        let ram = scanlines(&path, None, usize::MAX)?.unwrap();
        let disk = scanlines(&path, None, 0)?.unwrap();
        assert!(matches!(ram, Pixels::Memory(_)));
        assert!(matches!(disk, Pixels::Large { .. }));
        assert_eq!(disk.dimensions(), input.dimensions());
        for (x, y, px) in input.pixels() {
            assert_eq!(disk.read(|img| img.get_pixel(x, y))?, px);
            assert_eq!(ram.read(|img| img.get_pixel(x, y))?, px);
        }
        let region = || Region {
            x: 0,
            y: 0,
            w: 65,
            h: 3,
            step: 4,
        };
        assert_eq!(disk.tile(region())?, ram.tile(region())?);
    }
    Ok(())
}
