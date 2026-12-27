use crate::{
    blocks,
    color::Transform,
    raster::{STORAGE_ERROR, preview},
};
use image::{ImageDecoder, Rgba, RgbaImage};
use memmap2::MmapMut;

// The decoder writes its final frame directly into a private file. The OS can
// evict clean pages as the user moves. No second full-frame copy is needed.
pub struct Mapped {
    data: MmapMut,
    channels: usize,
    pub size: (u32, u32),
    pub small: RgbaImage,
    pub step: u32,
}

impl Mapped {
    pub(super) fn decode(mut decoder: impl ImageDecoder, budget: u64) -> Result<Self, String> {
        let (w, h) = decoder.dimensions();
        let len = decoder.total_bytes();
        let step = preview::step(w, h)?;
        let overview = u64::from(w.div_ceil(step)) * u64::from(h.div_ceil(step)) * 4;
        if budget < (64 << 20) + overview {
            return Err("JPEG XL の作業用メモリが足りません。他のアプリを閉じてください".into());
        }
        let color = decoder.color_type();
        let channels = color.channel_count() as usize;
        let bytes = (color.bytes_per_pixel() as usize) / channels;
        let icc = decoder.icc_profile().map_err(|e| e.to_string())?;
        let transform = Transform::new(icc.as_deref(), channels, (bytes * 8) as u8)?;
        let (dir, file) = blocks::temporary()?;
        // Reserve actual blocks before mmap: a sparse file on a full volume
        // could terminate the process with SIGBUS when a dirty page is written.
        if len > isize::MAX as u64
            || fs2::available_space(dir)
                .unwrap_or(0)
                .saturating_sub(256 << 20)
                < len
        {
            return Err(format!(
                "JPEG XL の一時保存に空き容量が必要です（{} MiB）",
                len.div_ceil(1 << 20) + 256
            ));
        }
        fs2::FileExt::allocate(&file, len).map_err(|_| STORAGE_ERROR)?;
        // SAFETY: anonymous temporary file with no other readers or writers.
        let mut data = unsafe { MmapMut::map_mut(&file) }.map_err(|_| STORAGE_ERROR)?;
        decoder
            .read_image(&mut data)
            .map_err(|e| format!("JPEG XL を展開できません。{e}"))?;
        match bytes {
            1 => transform.bytes(&mut data)?,
            2 => {
                // SAFETY: mmap is page aligned and all u16 bit patterns are valid.
                let (_, words, _) = unsafe { data.align_to_mut::<u16>() };
                transform.words(words)?;
                for i in 0..data.len() / 2 {
                    let value = u16::from_ne_bytes([data[2 * i], data[2 * i + 1]]);
                    data[i] = ((value as u32 + 128) / 257) as u8;
                }
            }
            4 => {
                for i in 0..data.len() / 4 {
                    let v = f32::from_ne_bytes(
                        data[i * 4..][..4].try_into().map_err(|_| STORAGE_ERROR)?,
                    );
                    data[i] = (v * 255.).round() as u8;
                }
            }
            _ => return Err("JPEG XL の画素形式に対応していません".into()),
        }
        let mut out = Self {
            data,
            channels,
            size: (w, h),
            small: RgbaImage::default(),
            step,
        };
        out.small = RgbaImage::from_fn(w.div_ceil(step), h.div_ceil(step), |x, y| {
            out.pixel(x * step, y * step)
        });
        Ok(out)
    }
    pub fn pixel(&self, x: u32, y: u32) -> Rgba<u8> {
        let i = (y as usize * self.size.0 as usize + x as usize) * self.channels;
        let p = &self.data[i..];
        Rgba(match self.channels {
            1 => [p[0], p[0], p[0], 255],
            2 => [p[0], p[0], p[0], p[1]],
            3 => [p[0], p[1], p[2], 255],
            _ => [p[0], p[1], p[2], p[3]],
        })
    }
}
