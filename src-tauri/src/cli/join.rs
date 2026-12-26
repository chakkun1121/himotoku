use super::{Matcher, Options, PathBuf, Result, Surface, edit, raster};

pub(super) fn join(paths: &[PathBuf], correct: bool, opts: &Options) -> Result<Surface> {
    if paths.len() < 2 {
        return Err("連結には画像を2枚以上指定してください".into());
    }
    let mut matcher = Matcher::default();
    let mut layout = Vec::new();
    let (mut width, mut y, mut min, mut max) = (0u32, 0i64, 0i64, 0i64);
    let mut height = 0;
    let mut previous = 0;
    for (i, path) in paths.iter().enumerate() {
        let auto = correct || opts.auto_pairs.contains(&i);
        // Only decode the two neighbours of a requested seam for correlation.
        let match_page = auto || opts.auto_pairs.contains(&(i + 1));
        if !auto {
            matcher = Matcher::default()
        }
        eprintln!(
            "{} {}/{} {}",
            if match_page {
                "重なり補正"
            } else {
                "寸法確認"
            },
            i + 1,
            paths.len(),
            path.display()
        );
        let (w, h, seam) = if match_page {
            let pixels = raster::decode(path, None)?;
            let (w, h) = pixels.dimensions();
            (
                w,
                h,
                matcher
                    .push(&pixels, if i == 0 { h } else { height })?
                    .unwrap_or_default(),
            )
        } else {
            let (w, h) = edit::dimensions::size(path)?;
            (w, h, (0, 0))
        };
        if i == 0 {
            height = h;
        }
        let scaled = ((w as f64 * height as f64 / h as f64).round() as u32).max(1);
        let (overlap, dy) = if let Some(&(overlap, dy)) = opts.seams.get(&i) {
            if overlap.unsigned_abs() >= scaled.min(previous) || dy.unsigned_abs() >= height {
                return Err("区間の調整量が画像サイズ以上です".into());
            }
            (i64::from(overlap), dy)
        } else {
            (i64::from(seam.0.min(scaled - 1)), seam.1)
        };
        previous = scaled;
        if i > 0 {
            eprintln!("区間 {i} 重なり {overlap} 上下差 {dy}")
        }
        width = width
            .checked_add(u32::try_from(i64::from(scaled) - overlap)?)
            .ok_or("連結幅が大きすぎます")?;
        y += i64::from(dy);
        min = min.min(y);
        max = max.max(y);
        layout.push((width, y, scaled));
    }
    let mut out = Surface::new(width, (max - min + i64::from(height)).try_into()?)?;
    for (i, (right, top, w)) in layout.into_iter().enumerate() {
        eprintln!("合成 {}/{}", i + 1, paths.len());
        let pixels = raster::decode(&paths[i], None)?;
        let step = (1024 * 1024 / w).clamp(1, 256);
        pixels.read(|src| -> Result<()> {
            for y in (0..height).step_by(step as usize) {
                let strip = edit::strip(src, w, height, y, step.min(height - y));
                out.put(width - right, (top - min) as u32 + y, &strip)?;
            }
            Ok(())
        })??;
    }
    Ok(out)
}
