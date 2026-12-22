// The same right-to-left page grid as packages/core/printing.ts. Only one
// JPEG cell is resident at a time, regardless of the number of PDF pages.
use super::{Options, Result};
use crate::edit::Edit;
use image::{GenericImageView, Rgb, RgbImage, Rgba};
use std::{
    fs::File,
    io::{BufWriter, Seek, Write},
};

struct Document<'a> {
    file: BufWriter<&'a mut File>,
    offsets: Vec<u64>,
}
impl Document<'_> {
    fn object(&mut self, id: usize, body: &str, stream: Option<&[u8]>) -> Result<()> {
        self.offsets[id] = self.file.stream_position()?;
        write!(self.file, "{id} 0 obj\n<< {body}")?;
        if let Some(data) = stream {
            writeln!(self.file, " /Length {} >>\nstream", data.len())?;
            self.file.write_all(data)?;
            writeln!(self.file, "\nendstream")?;
        } else {
            writeln!(self.file, " >>")?
        }
        writeln!(self.file, "endobj")?;
        Ok(())
    }
    fn finish(mut self) -> Result<()> {
        let pos = self.file.stream_position()?;
        if pos >= 10_000_000_000 {
            return Err("PDFが大きすぎます。範囲を分けてください".into());
        }
        let n = self.offsets.len();
        writeln!(self.file, "xref\n0 {n}\n0000000000 65535 f ")?;
        for off in &self.offsets[1..] {
            writeln!(self.file, "{off:010} 00000 n ")?
        }
        writeln!(
            self.file,
            "trailer\n<< /Size {n} /Root 1 0 R >>\nstartxref\n{pos}\n%%EOF"
        )?;
        self.file.flush()?;
        Ok(())
    }
}

fn paper(opts: &Options) -> Result<(f64, f64)> {
    let (pw, ph): (f64, f64) = match opts.paper.as_deref().unwrap_or("A4") {
        "A4" => (297., 210.),
        "A3" => (420., 297.),
        "B4" => (364., 257.),
        "B5" => (257., 182.),
        "A4P" => (210., 297.),
        "A3P" => (297., 420.),
        "B4P" => (257., 364.),
        "B5P" => (182., 257.),
        value => {
            let (w, h) = value.split_once('x').ok_or(
                "用紙は A4、A3、B4、B5 または 幅x高さ。縦向きの定形用紙は末尾に P を付けます",
            )?;
            (w.parse()?, h.parse()?)
        }
    };
    if !(50.0..=1200.).contains(&pw) || !(50.0..=1200.).contains(&ph) {
        return Err("印刷用紙の寸法を確認してください".into());
    }
    Ok((pw, ph))
}

pub fn grid(file: &mut File, opts: &Options) -> Result<()> {
    let (pw, ph) = paper(opts)?;
    if pw.min(ph) < 110. {
        return Err("方眼用紙は縦横とも110 mm以上にしてください".into());
    }
    let pt = 72. / 25.4;
    let mut doc = Document {
        file: BufWriter::new(file),
        offsets: vec![0; 6],
    };
    writeln!(doc.file, "%PDF-1.4")?;
    doc.object(1, "/Type /Catalog /Pages 2 0 R", None)?;
    doc.object(2, "/Type /Pages /Count 1 /Kids [3 0 R]", None)?;
    doc.object(3,&format!("/Type /Page /Parent 2 0 R /MediaBox [0 0 {:.5} {:.5}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R",pw*pt,ph*pt),None)?;
    // Centre the 10 mm grid, allowing partial squares at the sheet edges.
    let mut lines = format!("0.6 G {:.5} w\n", 0.15 * pt);
    for (span, vertical) in [(pw, true), (ph, false)] {
        let n = (span / 20.).ceil() as i32;
        for i in 1 - n..n {
            let d = (span / 2. + 10. * i as f64) * pt;
            if vertical {
                lines.push_str(&format!("{d:.5} 0 m {d:.5} {:.5} l S\n", ph * pt));
            } else {
                lines.push_str(&format!("0 {d:.5} m {:.5} {d:.5} l S\n", pw * pt));
            }
        }
    }
    // Measure the central square centre-to-centre. Keep the outer stroke inside the page.
    for (w, h, stroke) in [(100., 100., 0.5), (pw - 1., ph - 1., 1.)] {
        lines.push_str(&format!(
            "0 G {:.5} w {:.5} {:.5} {:.5} {:.5} re S\n",
            stroke * pt,
            (pw - w) / 2. * pt,
            (ph - h) / 2. * pt,
            w * pt,
            h * pt
        ));
    }
    // Four paper-edge rulers. Coordinates are PDF millimetres, before driver scaling.
    lines.push_str("0 G 0 g 0.45 w\n");
    for i in 1..=20 {
        let d = i as f64;
        let tick = if i % 5 == 0 { 5. } else { 2.5 };
        let (cx, cy) = (pw / 2., ph / 2.);
        for (x, y, dx, dy) in [
            (d, cy, 0., tick),
            (pw - d, cy, 0., tick),
            (cx, d, tick, 0.),
            (cx, ph - d, tick, 0.),
        ] {
            lines.push_str(&format!(
                "{:.5} {:.5} m {:.5} {:.5} l S\n",
                (x - dx) * pt,
                (y - dy) * pt,
                (x + dx) * pt,
                (y + dy) * pt
            ));
        }
        if i % 5 == 0 {
            let half = if i == 5 { 0.7 } else { 1.4 };
            for (x, y) in [
                (d, cy + 7.),
                (pw - d, cy + 7.),
                (cx + 8., d),
                (cx + 8., ph - d),
            ] {
                lines.push_str(&format!(
                    "BT /F1 7 Tf {:.5} {:.5} Td ({i}) Tj ET\n",
                    (x - half) * pt,
                    (y - 0.85) * pt
                ));
            }
        }
    }
    doc.object(4, "", Some(lines.as_bytes()))?;
    doc.object(5, "/Type /Font /Subtype /Type1 /BaseFont /Helvetica", None)?;
    doc.finish()
}

pub fn save(
    file: &mut File,
    e: Edit,
    opts: &Options,
    src: &impl GenericImageView<Pixel = Rgba<u8>>,
) -> Result<()> {
    let sheet = opts.worksheet.is_some();
    let dots = match opts.worksheet.as_deref() {
        Some("dots") => true,
        Some("blank") | None => false,
        _ => return Err("メモ欄は dots または blank を指定してください".into()),
    };
    let (pw, ph) = paper(opts)?;
    if opts.print_scale.is_some() && !sheet && opts.height.is_none() {
        return Err("通常印刷の補正には --height-mm を指定してください".into());
    }
    let correction = opts.print_scale.unwrap_or(1.);
    if sheet && (opts.rows.is_some() || opts.saturation.is_some()) {
        return Err("ワークシートは1段固定です。彩度は --color で指定してください".into());
    }
    if !sheet && (opts.opacity.is_some() || opts.color.is_some()) {
        return Err("--color、--opacity はワークシート専用です".into());
    }
    let mono = match opts.color.as_deref() {
        Some("mono") => true,
        Some("color") => false,
        None => sheet,
        _ => return Err("色は mono または color を指定してください".into()),
    };
    let brightness = opts.brightness.unwrap_or(100);
    let contrast = opts.contrast.unwrap_or(100);
    let opacity = opts.opacity.unwrap_or(if sheet { 70 } else { 100 });
    let saturation = opts.saturation.unwrap_or(if mono { 0 } else { 100 });
    if !(50..=150).contains(&brightness)
        || !(20..=250).contains(&contrast)
        || !(10..=100).contains(&opacity)
        || saturation > 200
    {
        return Err("明るさ、コントラスト、不透明度、彩度の範囲を確認してください".into());
    }
    let b = brightness as f64 / 100.;
    let c = contrast as f64 / 100.;
    let alpha = opacity as f64 / 100.;
    let sat = saturation as f64 / 100.;
    let gain = b * c * alpha;
    let offset = (1. - alpha) * 255. + 127.5 * (1. - c) * alpha * if sheet { b } else { 1. };
    let rows = opts.rows.unwrap_or(1) as usize;
    if !(1..=32).contains(&rows) {
        return Err("段数は1～32です".into());
    }
    let band = ph / rows as f64;
    let overlap = opts.overlap.unwrap_or(if sheet { 5. } else { 0. }) * correction;
    let height = opts.height.unwrap_or(if sheet { 100. } else { band }) * correction;
    if !(0.0..=band.min(pw) - 1.).contains(&overlap) || !height.is_finite() || height <= 0. {
        return Err("印刷高さまたはのりしろが不正です".into());
    }
    if sheet && height >= ph {
        return Err("画像の高さは用紙の高さより小さくしてください".into());
    }
    let margin = if sheet { (ph - height) / 2. } else { 0. };
    let scale = height / e.h as f64;
    let width = scale * e.w as f64;
    let nx = (width / (pw - overlap)).ceil() as usize;
    let ny = if height <= band + 0.01 {
        1
    } else {
        (height / (band - overlap)).ceil() as usize
    };
    let cells = nx.saturating_mul(ny);
    if !(1..=100000).contains(&cells) {
        return Err("印刷範囲を分けてください".into());
    }
    let pages = cells.div_ceil(rows);
    let mut doc = Document {
        file: BufWriter::new(file),
        offsets: vec![0; 3 + pages * 2 + cells],
    };
    writeln!(doc.file, "%PDF-1.4")?;
    doc.object(1, "/Type /Catalog /Pages 2 0 R", None)?;
    let kids = (0..pages)
        .map(|p| format!("{} 0 R ", 3 + p * 2))
        .collect::<String>();
    doc.object(
        2,
        &format!("/Type /Pages /Count {pages} /Kids [{kids}]"),
        None,
    )?;
    let pt = 72. / 25.4;
    let dpi = (1. / scale).min(300. / 25.4);
    let (sin, cos) = e.angle.to_radians().sin_cos();
    let (cx, cy) = (src.width() as f64 / 2., src.height() as f64 / 2.);
    let mut guides = String::new();
    if dots {
        guides.push_str("q 0.706 G 1 J 0.85 w\n");
        let gap = 5. * correction;
        let mut y = gap;
        while y < margin - 0.01 {
            for py in [y, ph - margin + y] {
                let mut x = gap;
                while x < pw {
                    guides.push_str(&format!(
                        "{0:.3} {1:.3} m {0:.3} {1:.3} l S\n",
                        x * pt,
                        py * pt
                    ));
                    x += gap;
                }
            }
            y += gap;
        }
        guides.push_str("Q\n");
    }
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
                    let p = src.get_pixel(a as u32, b as u32);
                    let channels: [f64; 3] =
                        std::array::from_fn(|k| 255. - (255. - p[k] as f64) * p[3] as f64 / 255.);
                    let gray = (0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2])
                        * (1. - sat);
                    Rgb(channels.map(|v| ((gray + v * sat) * gain + offset).round() as u8))
                },
            );
            let mut data = Vec::new();
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut data, 95).encode_image(&rgb)?;
            let obj = 3 + pages * 2 + i;
            doc.object(obj,&format!("/Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",rgb.width(),rgb.height()),Some(&data))?;
            resources.push_str(&format!("/I{i} {obj} 0 R "));
            commands.push_str(&format!(
                "q {:.5} 0 0 {:.5} 0 {:.5} cm /I{i} Do Q\n",
                w * pt,
                h * pt,
                (ph - margin - (i % rows) as f64 * band - h) * pt
            ));
        }
        doc.object(id,&format!("/Type /Page /Parent 2 0 R /MediaBox [0 0 {:.5} {:.5}] /Resources << /XObject << {resources} >> >> /Contents {} 0 R",pw*pt,ph*pt,id+1),None)?;
        doc.object(id + 1, "", Some(commands.as_bytes()))?;
    }
    doc.finish()
}
