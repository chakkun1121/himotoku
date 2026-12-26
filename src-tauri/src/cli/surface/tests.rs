use super::*;
#[test]
fn mapped_edits_preserve_spilled_pixels() -> Result<()> {
    let mut surface = Surface {
        width: 7,
        height: 3,
        storage: Storage::Spill(Surface::spill(84)?),
    };
    let color = image::Rgba([128, 70, 40, 255]);
    surface.put(4, 1, &image::RgbaImage::from_pixel(3, 2, color))?;
    surface.view(|img| {
        assert_eq!(*img.get_pixel(6, 2), color);
        assert_eq!(img.get_pixel(2, 2)[3], 0);
        Ok(())
    })
}
#[test]
fn spill_preserves_offsets_and_transparent_padding() -> Result<()> {
    let mut out = Surface {
        width: 7,
        height: 3,
        storage: Storage::Spill(Surface::spill(84)?),
    };
    let color = image::Rgba([71, 88, 112, 255]);
    let tile = image::RgbaImage::from_pixel(3, 2, color);
    assert!(out.put(5, 0, &tile).is_err());
    out.put(4, 1, &tile)?;
    out.put(0, 0, &tile)?;
    let mut png = tempfile::tempfile()?;
    out.save(&mut png, &Default::default())?;
    png.rewind()?;
    let image = image::load(std::io::BufReader::new(png), image::ImageFormat::Png)?.into_rgba8();
    assert_eq!(image.dimensions(), (7, 3));
    assert_eq!(*image.get_pixel(6, 2), color);
    assert_eq!(*image.get_pixel(2, 1), color);
    assert_eq!(image.get_pixel(3, 1)[3], 0);
    Ok(())
}
