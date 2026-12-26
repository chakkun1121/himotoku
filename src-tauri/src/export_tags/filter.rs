use super::*;

pub(super) fn native(path: &Path) -> Result<Vec<Field>> {
    let mut data = Vec::new();
    File::open(path)?.take(8 << 20).read_to_end(&mut data)?;
    Ok(fields::read(&data))
}
pub(super) fn copyable(k: &str, v: &Json) -> bool {
    let Some((group, key)) = k.split_once(':') else {
        return false;
    };
    if !k
        .bytes()
        .all(|c| c.is_ascii_alphanumeric() || b":_-".contains(&c))
        || key.contains(':')
        || v.as_str().is_some_and(|s| s.starts_with("(Binary data "))
    {
        return false;
    }
    if group == "IFD0" {
        return matches!(
            key,
            "Artist"
                | "Copyright"
                | "DocumentName"
                | "ImageDescription"
                | "Make"
                | "Model"
                | "DateTime"
                | "ModifyDate"
                | "HostComputer"
                | "XResolution"
                | "YResolution"
                | "ResolutionUnit"
                | "XPTitle"
                | "XPComment"
                | "XPAuthor"
                | "XPKeywords"
                | "XPSubject"
        );
    }
    (group.starts_with("XMP-") || matches!(group, "IPTC" | "GPS" | "ExifIFD" | "Photoshop" | "PNG"))
        && !matches!(
            key,
            "CreatorTool"
                | "Software"
                | "ProcessingSoftware"
                | "Orientation"
                | "ImageWidth"
                | "ImageHeight"
                | "ImageLength"
                | "ExifImageWidth"
                | "ExifImageHeight"
                | "PixelXDimension"
                | "PixelYDimension"
                | "ColorSpace"
                | "ICCProfile"
                | "ColorType"
                | "Compression"
                | "Filter"
                | "Interlace"
                | "BitDepth"
                | "Gamma"
                | "SRGBRendering"
                | "BitsPerSample"
                | "SamplesPerPixel"
                | "PhotometricInterpretation"
                | "PlanarConfiguration"
                | "ImageUniqueID"
                | "ComponentsConfiguration"
                | "SubjectArea"
                | "SubjectLocation"
                | "PixelsPerUnitX"
                | "PixelsPerUnitY"
                | "PixelUnits"
                | "ThumbnailImage"
                | "PreviewImage"
                | "Thumbnails"
                | "HistorySoftwareAgent"
        )
}
