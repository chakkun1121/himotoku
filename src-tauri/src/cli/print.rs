// The same right-to-left page grid as packages/core/printing.ts. Only one
// JPEG cell is resident at a time, regardless of the number of PDF pages.
use super::{Options, Result};
use crate::edit::Edit;
use image::{GenericImageView, Rgb, RgbImage, Rgba};
use std::{
    fs::File,
    io::{BufWriter, Seek, Write},
};

const PT_PER_MM: f64 = 72. / 25.4;

struct Document<'a> {
    file: BufWriter<&'a mut File>,
    offsets: Vec<u64>,
}
impl<'a> Document<'a> {
    fn new(file: &'a mut File, objects: usize) -> Result<Self> {
        let mut doc = Self {
            file: BufWriter::new(file),
            offsets: vec![0; objects + 1],
        };
        writeln!(doc.file, "%PDF-1.4")?;
        doc.object(1, "/Type /Catalog /Pages 2 0 R", None)?;
        Ok(doc)
    }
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

pub use grid::grid;
pub use pages::save;
mod color;
mod grid;
mod layout;
mod pages;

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
