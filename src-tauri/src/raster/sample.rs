use super::{GenericImageView, Region};

pub(super) fn validate((width, height): (u32, u32), r: Region) -> Result<(), String> {
    let Region { x, y, w, h, step } = r;
    if !step.is_power_of_two()
        || w == 0
        || h == 0
        || w > 512
        || h > 512
        || x as u64 + (w - 1) as u64 * step as u64 >= width as u64
        || y as u64 + (h - 1) as u64 * step as u64 >= height as u64
    {
        return Err("タイルの範囲が不正です".into());
    }
    Ok(())
}

pub(super) fn sample(
    image: &impl GenericImageView<Pixel = image::Rgba<u8>>,
    r: Region,
) -> Result<Vec<u8>, String> {
    validate(image.dimensions(), r)?;
    let Region { x, y, w, h, step } = r;
    let mut out = Vec::with_capacity((w * h * 4) as usize);
    for row in 0..h {
        for col in 0..w {
            let px = x + col * step;
            let py = y + row * step;
            if step == 1 {
                out.extend(image.get_pixel(px, py).0);
                continue;
            }
            let mut sum = [0u32; 4];
            // Four samples reduce aliasing without scanning the whole image per frame.
            for dy in [step / 4, step - step / 4 - 1] {
                for dx in [step / 4, step - step / 4 - 1] {
                    let p = image.get_pixel(
                        px.saturating_add(dx).min(image.width() - 1),
                        py.saturating_add(dy).min(image.height() - 1),
                    );
                    for (a, b) in sum.iter_mut().zip(p.0) {
                        *a += b as u32;
                    }
                }
            }
            out.extend(sum.map(|v| (v / 4) as u8));
        }
    }
    Ok(out)
}
