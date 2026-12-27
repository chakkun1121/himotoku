use super::{BufReader, File, workers::Workers};
use image::{ColorType as C, ImageDecoder, ImageResult};
use jxl::api::{Event, JxlDecoder, JxlOutputBuffer, JxlPixelFormat};

pub(super) struct Frame {
    input: BufReader<File>,
    codec: JxlDecoder,
    size: (u32, u32),
    color: C,
    pub workers: Workers,
}

impl Frame {
    pub fn new(mut input: BufReader<File>) -> Result<Self, String> {
        let mut codec = JxlDecoder::new(Default::default());
        if codec
            .process(&mut input, None, None)
            .map_err(|e| e.to_string())?
            != Event::BasicInfo
        {
            return Err("ヘッダーが不完全です".into());
        }
        let info = codec.basic_info().ok_or("画像情報がありません")?;
        let dim = |n: usize| u32::try_from(n).map_err(|e| e.to_string());
        let size = (dim(info.size.0)?, dim(info.size.1)?);
        let gray = codec
            .current_pixel_format()
            .ok_or("画素情報がありません")?
            .color_type
            .is_grayscale();
        let (color, color_type, format) = super::format::output(info, gray);
        codec
            .set_pixel_format(JxlPixelFormat {
                color_type,
                color_data_format: Some(format),
                extra_channel_format: vec![None; info.extra_channels.len()],
            })
            .map_err(|e| e.to_string())?;
        Ok(Self {
            input,
            codec,
            size,
            color,
            workers: Workers(1),
        })
    }
}

impl ImageDecoder for Frame {
    fn dimensions(&self) -> (u32, u32) {
        self.size
    }
    fn color_type(&self) -> C {
        self.color
    }
    fn icc_profile(&mut self) -> ImageResult<Option<Vec<u8>>> {
        Ok(self
            .codec
            .output_color_profile()
            .and_then(|p| p.try_as_icc())
            .map(|p| p.into_owned()))
    }
    fn read_image_boxed(self: Box<Self>, buf: &mut [u8]) -> ImageResult<()> {
        (*self).read_image(buf)
    }
    fn read_image(mut self, buf: &mut [u8]) -> ImageResult<()> {
        let rows = self.size.1 as usize;
        let stride = buf.len() / rows;
        let mut output = [JxlOutputBuffer::new(buf, rows, stride)];
        loop {
            match self
                .codec
                .process(&mut self.input, Some(&mut output), Some(&mut self.workers))
                .map_err(|e| std::io::Error::other(e.to_string()))?
            {
                Event::FrameHeader => continue,
                Event::FrameComplete { .. } => return Ok(()),
                _ => return Err(std::io::Error::other("JPEG XL のデータが不完全です").into()),
            }
        }
    }
}
