use super::{Edit, GenericImageView, Layer, Options, Pixel, Result, Source, edit};

pub(super) fn layer(src: &impl GenericImageView) -> Layer {
    Layer {
        source: Source { id: 0, index: 0 },
        x: 0,
        y: 0,
        w: src.width(),
        h: src.height(),
    }
}
pub(super) fn area(
    src: &impl GenericImageView<Pixel = Pixel>,
    opts: &Options,
    size: (u32, u32),
) -> Result<Edit> {
    let (w, h) = size;
    let mut e = if opts.trim {
        let mut sample = edit::sample_buffer(w, h);
        edit::background::sample(&mut sample, src, &Layer { w, h, ..layer(src) }, (w, h));
        edit::background::bounds(&sample, w, h)?
    } else {
        Edit {
            x: 0,
            y: 0,
            w,
            h,
            angle: opts.angle.unwrap_or(0.),
        }
    };
    if let Some([x, y, w, h]) = opts.crop {
        if w == 0
            || h == 0
            || x.checked_add(w).is_none_or(|n| n > e.w)
            || y.checked_add(h).is_none_or(|n| n > e.h)
        {
            return Err("切り取り範囲が画像外です".into());
        }
        e.x += i64::from(x);
        e.y += y;
        e.w = w;
        e.h = h;
    }
    if let Some([a, b]) = opts.ratio {
        if a == 0 || b == 0 {
            return Err("縦横比は正の整数で指定してください".into());
        }
        let (mut gcd, mut r) = (a, b);
        while r > 0 {
            (gcd, r) = (r, gcd % r)
        }
        let (a, b) = (a / gcd, b / gcd);
        let n = (e.w / a).min(e.h / b);
        if n == 0 {
            return Err("比率に対して範囲が小さすぎます".into());
        }
        e.x += i64::from((e.w - n * a) / 2);
        e.y += (e.h - n * b) / 2;
        e.w = n * a;
        e.h = n * b;
    }
    Ok(e)
}

// Use the same reduced source as the GUI for large compressed scans.
pub(super) fn local_area(pixels: &crate::raster::Pixels, opts: &Options) -> Result<Edit> {
    let size = pixels.dimensions();
    if let crate::raster::Pixels::Large { small, .. } = pixels {
        return area(small, opts, size);
    }
    pixels.read(|src| area(src, opts, size))?
}
