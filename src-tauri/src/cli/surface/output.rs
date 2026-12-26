use super::{BufWriter, File, Read, Result, Seek, Storage, Surface, Write};

impl Surface {
    // Only the private, completed temporary file is mapped. The view cannot
    // outlive this call and no writer or path to the file escapes Surface.
    pub fn view<T>(
        self,
        f: impl FnOnce(&image::ImageBuffer<image::Rgba<u8>, &[u8]>) -> Result<T>,
    ) -> Result<T> {
        let map;
        let bytes = match &self.storage {
            Storage::Ram(data) => data.as_slice(),
            Storage::Spill(file) => {
                // SAFETY: exclusive ownership of the anonymous file until unmap.
                map = unsafe { memmap2::Mmap::map(file)? };
                &map[..]
            }
        };
        f(
            &image::ImageBuffer::from_raw(self.width, self.height, bytes)
                .ok_or("画像サイズが不正です")?,
        )
    }
    pub fn save(self, file: &mut File, tags: &crate::export_tags::Tags) -> Result<()> {
        let mut output = BufWriter::new(file);
        let mut writer = tags.png(&mut output, self.width, self.height)?;
        let mut stream = writer.stream_writer_with_size(128 << 10)?;
        match self.storage {
            Storage::Ram(buf) => stream.write_all(&buf)?,
            Storage::Spill(mut src) => {
                src.rewind()?;
                let mut buf = vec![0u8; 1024 * 1024];
                loop {
                    let n = src.read(&mut buf)?;
                    if n == 0 {
                        break;
                    }
                    stream.write_all(&buf[..n])?;
                }
            }
        }
        stream.finish()?;
        writer.finish()?;
        output.flush()?;
        Ok(())
    }
}
