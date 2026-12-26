use super::{
    Document, Edit, File, GenericImageView, Options, PT_PER_MM, Result, Rgb, RgbImage, Rgba, color,
    layout,
};

pub fn save(
    file: &mut File,
    e: Edit,
    opts: &Options,
    src: &impl GenericImageView<Pixel = Rgba<u8>>,
) -> Result<()> {
    let layout::Layout {
        rows,
        cells,
        nx,
        ny,
        pw,
        ph,
        band,
        overlap,
        width,
        height,
        margin,
        scale,
        guides,
    } = layout::Layout::new(opts, e)?;
    let correct = color::correction(opts)?;
    let pages = cells.div_ceil(rows);
    let mut doc = Document::new(file, 2 + pages * 2 + cells)?;
    let kids = (0..pages)
        .map(|p| format!("{} 0 R ", 3 + p * 2))
        .collect::<String>();
    doc.object(
        2,
        &format!("/Type /Pages /Count {pages} /Kids [{kids}]"),
        None,
    )?;
    let dpi = (1. / scale).min(300. / 25.4);
    let (sin, cos) = e.angle.to_radians().sin_cos();
    let (cx, cy) = (src.width() as f64 / 2., src.height() as f64 / 2.);
    for page in 0..pages {
        let mut resources = String::new();
        let mut commands = guides.clone();
        let id = 3 + page * 2;
        for i in page * rows..((page + 1) * rows).min(cells) {
            let x = (nx - 1 - i / ny) as f64 * (pw - overlap);
            let y = (i % ny) as f64 * (band - overlap);
            let w = (width - x).min(pw);
            let h = (height - y).min(band);
            let dpi = dpi
                .min((12_000_000. / (w * h)).sqrt())
                .min(8192. / w.max(h));
            let rgb = RgbImage::from_fn(
                (w * dpi).round().max(1.) as u32,
                (h * dpi).round().max(1.) as u32,
                |u, v| {
                    let dx = e.x as f64 + (x + (u as f64 + 0.5) / dpi) / scale - cx;
                    let dy = e.y as f64 + (y + (v as f64 + 0.5) / dpi) / scale - cy;
                    let a = cx + cos * dx + sin * dy;
                    let b = cy - sin * dx + cos * dy;
                    if a < 0. || b < 0. || a >= src.width() as f64 || b >= src.height() as f64 {
                        return Rgb([255; 3]);
                    }
                    correct(src.get_pixel(a as u32, b as u32))
                },
            );
            let mut data = Vec::new();
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut data, 95).encode_image(&rgb)?;
            let obj = 3 + pages * 2 + i;
            doc.object(obj,&format!("/Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",rgb.width(),rgb.height()),Some(&data))?;
            resources.push_str(&format!("/I{i} {obj} 0 R "));
            commands.push_str(&format!(
                "q {:.5} 0 0 {:.5} 0 {:.5} cm /I{i} Do Q\n",
                w * PT_PER_MM,
                h * PT_PER_MM,
                (ph - margin - (i % rows) as f64 * band - h) * PT_PER_MM
            ));
        }
        doc.object(id,&format!("/Type /Page /Parent 2 0 R /MediaBox [0 0 {:.5} {:.5}] /Resources << /XObject << {resources} >> >> /Contents {} 0 R",pw*PT_PER_MM,ph*PT_PER_MM,id+1),None)?;
        doc.object(id + 1, "", Some(commands.as_bytes()))?;
    }
    doc.finish()
}
