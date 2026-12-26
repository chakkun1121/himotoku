use super::*;

// TIFF text fields are NUL terminated. Preserve the source byte encoding,
// including UTF-8 and legacy camera strings, without lossy ASCII conversion.
struct TiffText<'a>(&'a [u8]);
impl tiff::encoder::TiffValue for TiffText<'_> {
    const BYTE_LEN: u8 = 1;
    const FIELD_TYPE: tiff::tags::Type = tiff::tags::Type::ASCII;
    fn count(&self) -> usize {
        self.0.len() + 1
    }
    fn data(&self) -> std::borrow::Cow<'_, [u8]> {
        let mut b = self.0.to_vec();
        b.push(0);
        b.into()
    }
}
impl Tags {
    pub fn webp(
        &self,
        output: &mut impl Write,
        encoded: &[u8],
        width: u32,
        height: u32,
        alpha: bool,
    ) -> Result<()> {
        fn chunk(out: &mut impl Write, id: &[u8; 4], bytes: &[u8]) -> std::io::Result<()> {
            out.write_all(id)?;
            out.write_all(&(bytes.len() as u32).to_le_bytes())?;
            out.write_all(bytes)?;
            if bytes.len() % 2 != 0 {
                out.write_all(&[0])?;
            }
            Ok(())
        }
        let icc = crate::color::srgb();
        let exif = self.exif(width, height)?;
        let payload = encoded
            .get(
                if encoded.get(12..16) == Some(b"VP8X") {
                    30
                } else {
                    12
                }..,
            )
            .ok_or("WebP が不正です")?;
        let len = 4
            + 18
            + 8
            + icc.len().next_multiple_of(2)
            + payload.len()
            + 8
            + exif.len().next_multiple_of(2);
        output.write_all(b"RIFF")?;
        output.write_all(&u32::try_from(len)?.to_le_bytes())?;
        output.write_all(b"WEBP")?;
        let mut header = [0u8; 10];
        header[0] = 0x28 | if alpha { 0x10 } else { 0 };
        header[4..7].copy_from_slice(&(width - 1).to_le_bytes()[..3]);
        header[7..].copy_from_slice(&(height - 1).to_le_bytes()[..3]);
        chunk(output, b"VP8X", &header)?;
        chunk(output, b"ICCP", &icc)?;
        output.write_all(payload)?;
        chunk(output, b"EXIF", &exif)?;
        Ok(())
    }
    pub fn tiff<W: Write + std::io::Seek, K: tiff::encoder::TiffKind>(
        &self,
        dir: &mut tiff::encoder::DirectoryEncoder<W, K>,
    ) -> Result<()> {
        use tiff::tags::Tag as T;
        dir.write_tag(T::IccProfile, crate::color::srgb().as_slice())?;
        dir.write_tag(T::Orientation, 1u16)?;
        for f in &self.fields {
            if f.tag.context() == Context::Tiff
                && let Value::Ascii(values) = &f.value
                && let Some(v) = values.first()
                && !v.contains(&0)
            {
                dir.write_tag(T::from_u16_exhaustive(f.tag.number()), TiffText(v))?;
            }
        }
        dir.write_tag(T::Software, TiffText(APP.as_bytes()))?;
        dir.write_tag(T::from_u16_exhaustive(700),r#"<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="ひもとく"/></rdf:RDF></x:xmpmeta>"#.as_bytes())?;
        Ok(())
    }
}
