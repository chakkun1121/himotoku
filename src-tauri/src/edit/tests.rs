use super::*;
#[test]
fn joined_png_preserves_both_measuring_strips() {
    let mut dest = RgbaImage::new(18, 11);
    let edit = Edit {
        x: 0,
        y: 0,
        w: 18,
        h: 11,
        angle: 0.,
    };
    for (index, x, y) in [(0, 8, 0), (1, 0, 1)] {
        let src = RgbaImage::from_fn(10, 10, |u, v| {
            let ink = if (v == 0 || v == 9) && u % 2 == 0 {
                0
            } else {
                255
            };
            image::Rgba([ink, ink, ink, 255])
        });
        paint_layer(
            &mut dest,
            &src,
            &Layer {
                source: Source { id: 1, index },
                x,
                y,
                w: 10,
                h: 10,
            },
            edit,
            (9., 5.5),
        );
    }
    let mut png = std::io::Cursor::new(Vec::new());
    dest.write_to(&mut png, ImageFormat::Png).unwrap();
    let saved = image::load_from_memory(png.get_ref()).unwrap();
    assert_eq!(saved.dimensions(), (18, 11));
    for (x, y) in [(0, 1), (0, 10), (12, 0), (12, 9)] {
        assert_eq!(saved.get_pixel(x, y).0, [0, 0, 0, 255]);
        assert_eq!(saved.get_pixel(x + 1, y).0, [255, 255, 255, 255]);
    }
}

#[test]
fn render_and_save() -> Result<(), String> {
    let mut img = RgbaImage::from_pixel(7, 5, image::Rgba([255, 255, 255, 255]));
    for y in 1..4 {
        for x in 1..6 {
            img.put_pixel(x, y, image::Rgba([80, 90, 100, 255]));
        }
    }
    let src = DynamicImage::ImageRgba8(img);
    let e = background::bounds(&src.to_rgba8(), 7, 5)?;
    assert_eq!((e.x, e.y, e.w, e.h), (1, 1, 5, 3));
    let mut dest = RgbaImage::new(e.w, e.h);
    paint_layer(
        &mut dest,
        &src,
        &Layer {
            source: Source { id: 1, index: 0 },
            x: 0,
            y: 0,
            w: 7,
            h: 5,
        },
        e,
        (3.5, 2.5),
    );
    assert!(dest.pixels().all(|p| p.0 == [80, 90, 100, 255]));
    let scene = DynamicImage::ImageRgba8(dest);
    for fmt in ["png", "webp", "jpg", "tiff"] {
        let path =
            std::env::temp_dir().join(format!("himotoku-export-{}.{fmt}", std::process::id()));
        let file = std::fs::File::create_new(&path).map_err(|e| e.to_string())?;
        if matches!(fmt, "png" | "tiff") {
            stream_image(
                &Default::default(),
                &mut { file },
                Edit {
                    x: 0,
                    y: 0,
                    w: 5,
                    h: 3,
                    angle: 0.,
                },
                fmt,
                92,
                |_| Ok(scene.to_rgba8()),
            )?;
        } else {
            encode(&Default::default(), scene.clone(), fmt, 92, file)?;
        }
        assert_eq!(raster::decode(&path, None)?.dimensions(), (5, 3));
        std::fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}
