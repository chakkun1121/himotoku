use super::{Document, File, Options, PT_PER_MM, Result, paper};

pub fn grid(file: &mut File, opts: &Options) -> Result<()> {
    let (pw, ph) = paper(opts)?;
    if pw.min(ph) < 110. {
        return Err("方眼用紙は縦横とも110 mm以上にしてください".into());
    }
    let mut doc = Document::new(file, 5)?;
    doc.object(2, "/Type /Pages /Count 1 /Kids [3 0 R]", None)?;
    doc.object(3,&format!("/Type /Page /Parent 2 0 R /MediaBox [0 0 {:.5} {:.5}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R",pw*PT_PER_MM,ph*PT_PER_MM),None)?;
    // Centre the 10 mm grid, allowing partial squares at the sheet edges.
    let mut lines = format!("0.6 G {:.5} w\n", 0.15 * PT_PER_MM);
    for (span, vertical) in [(pw, true), (ph, false)] {
        let n = (span / 20.).ceil() as i32;
        for i in 1 - n..n {
            let d = (span / 2. + 10. * i as f64) * PT_PER_MM;
            if vertical {
                lines.push_str(&format!("{d:.5} 0 m {d:.5} {:.5} l S\n", ph * PT_PER_MM));
            } else {
                lines.push_str(&format!("0 {d:.5} m {:.5} {d:.5} l S\n", pw * PT_PER_MM));
            }
        }
    }
    // Measure the central square centre-to-centre. Keep the outer stroke inside the page.
    for (w, h, stroke) in [(100., 100., 0.5), (pw - 1., ph - 1., 1.)] {
        lines.push_str(&format!(
            "0 G {:.5} w {:.5} {:.5} {:.5} {:.5} re S\n",
            stroke * PT_PER_MM,
            (pw - w) / 2. * PT_PER_MM,
            (ph - h) / 2. * PT_PER_MM,
            w * PT_PER_MM,
            h * PT_PER_MM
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
                (x - dx) * PT_PER_MM,
                (y - dy) * PT_PER_MM,
                (x + dx) * PT_PER_MM,
                (y + dy) * PT_PER_MM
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
                    (x - half) * PT_PER_MM,
                    (y - 0.85) * PT_PER_MM
                ));
            }
        }
    }
    doc.object(4, "", Some(lines.as_bytes()))?;
    doc.object(5, "/Type /Font /Subtype /Type1 /BaseFont /Helvetica", None)?;
    doc.finish()
}

pub(super) fn guides(dots: bool, correction: f64, margin: f64, pw: f64, ph: f64) -> String {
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
                        x * PT_PER_MM,
                        py * PT_PER_MM
                    ));
                    x += gap;
                }
            }
            y += gap;
        }
        guides.push_str("Q\n");
    }
    guides
}
