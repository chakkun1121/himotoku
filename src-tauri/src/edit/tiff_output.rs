use super::{BufWriter, Edit, RgbaImage};

// Retain a complete composite only when both it and the decoder working set
// fit. TIFF still uses bounded on-disk strips for efficient later viewing.
pub(super) fn fits_output(area: Edit, budget: usize) -> bool {
    u64::from(area.w) * u64::from(area.h) <= budget.saturating_sub(16 << 20) as u64 / 8
}
#[test]
fn export_memory_policy() {
    let area = Edit {
        x: 0,
        y: 0,
        w: 10000,
        h: 10000,
        angle: 0.,
    };
    assert!(fits_output(area, 2 << 30));
    assert!(!fits_output(area, 256 << 20));
}

pub(super) fn tiff_strips<K: tiff::encoder::TiffKind>(
    tags: &crate::export_tags::Tags,
    file: &mut std::fs::File,
    area: Edit,
    mut render: impl FnMut(Edit) -> Result<RgbaImage, String>,
) -> Result<(), String> {
    use std::io::Write;
    let budget = crate::memory::Memory::current().budget(0);
    if area.w as usize > budget / 8 {
        return Err("BigTIFF の１行が大きすぎます".into());
    }
    let rows = ((budget / 8).min(1 << 20) / area.w as usize).clamp(1, 256) as u32;
    let mut out = BufWriter::new(file);
    let err = |e: tiff::TiffError| e.to_string();
    let mut t = tiff::encoder::TiffEncoder::<_, K>::new_generic(&mut out).map_err(err)?;
    let mut image = t
        .new_image::<tiff::encoder::colortype::RGBA8>(area.w, area.h)
        .map_err(err)?;
    tags.tiff(image.encoder()).map_err(|e| e.to_string())?;
    image.rows_per_strip(rows).map_err(err)?;
    let full = if fits_output(area, budget) {
        Some(render(area)?)
    } else {
        None
    };
    for y in (0..area.h).step_by(rows as usize) {
        if let Some(pixels) = &full {
            let stride = area.w as usize * 4;
            image
                .write_strip(
                    &pixels.as_raw()
                        [y as usize * stride..(y + rows.min(area.h - y)) as usize * stride],
                )
                .map_err(err)?;
            continue;
        }
        let pixels = render(Edit {
            y: area.y + y,
            h: rows.min(area.h - y),
            ..area
        })?;
        image.write_strip(pixels.as_raw()).map_err(err)?;
    }
    image.finish().map_err(err)?;
    out.flush().map_err(|e| e.to_string())
}
