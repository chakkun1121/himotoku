use super::{Options, Result};
use crate::{
    edit::{self, Edit, Layer},
    raster::Source,
};
use image::{GenericImageView, Rgba};
use std::{fs::File, io::Write, path::PathBuf};

pub fn info(paths: Vec<PathBuf>) -> Result<()> {
    if paths.is_empty() {
        return Err("画像を指定してください".into());
    }
    let mut out = std::io::stdout().lock();
    writeln!(out, "[")?;
    for (i, path) in paths.into_iter().enumerate() {
        let path = path.canonicalize()?;
        let reader = crate::raster::reader(&path)?;
        let format = reader.format().map(|f| format!("{f:?}"));
        let (format, (width, height)) = if format.is_none()
            && let Some(size) = crate::jxl::size(&path)?
        {
            (Some("JPEG XL".to_owned()), size)
        } else if format.is_none()
            && let Some(size) = crate::jp2::size(&path)?
        {
            (Some("JPEG 2000".to_owned()), size)
        } else {
            (format, reader.into_dimensions()?)
        };
        let tags = crate::metadata::extract(&path)?;
        if i != 0 {
            writeln!(out, ",")?
        }
        serde_json::to_writer_pretty(
            &mut out,
            &serde_json::json!({
                "path":path, "bytes":path.metadata()?.len(), "width":width,
                "height":height, "format":format, "metadata":tags
            }),
        )?;
    }
    writeln!(out, "]")?;
    Ok(())
}

type Pixel = Rgba<u8>;
pub fn local(
    pixels: &crate::raster::Pixels,
    opts: &Options,
    format: &str,
    file: &mut File,
    tags: &crate::export_tags::Tags,
) -> Result<()> {
    let e = local_area(pixels, opts)?;
    pixels.read(|src| write(src, opts, format, file, tags, e))?
}

pub fn report(pixels: &crate::raster::Pixels, opts: &Options) -> Result<()> {
    if opts.detect {
        println!("{}", serde_json::to_string(&local_area(pixels, opts)?)?);
    } else {
        let [x, y, u, v] = opts.measure.ok_or("二点を指定してください")?;
        let (w, h) = pixels.dimensions();
        let valid = |x: f64, y: f64| (0.0..=w as f64).contains(&x) && (0.0..=h as f64).contains(&y);
        if !valid(x, y) || !valid(u, v) {
            return Err("測定点が画像外です".into());
        }
        let scale = match opts.pixels_per_cm {
            Some(s) => Some(s),
            None => pixels.read(|v| pitch(v).map(|mm| mm * 10.))?,
        };
        let pixels = (x - u).hypot(y - v);

        println!(
            "{}",
            serde_json::json!({"pixels":pixels,"pixels_per_cm":scale,"cm":scale.map(|s|pixels/s),"estimated":opts.pixels_per_cm.is_none()&&scale.is_some()})
        );
    }
    Ok(())
}

use area::{area, layer, local_area};
pub use output::export;
use output::write;
use ruler::pitch;

mod area;
mod output;
mod ruler;
