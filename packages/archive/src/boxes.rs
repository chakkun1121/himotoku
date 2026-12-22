// Scan a bounded prefix. Stop when a box extends beyond the supplied bytes.
pub fn find<'a>(mut bytes: &'a [u8], kind: &[u8; 4]) -> Option<&'a [u8]> {
    while bytes.len() >= 8 {
        let n = u32::from_be_bytes(bytes[..4].try_into().ok()?);
        let (start, len) = match n {
            0 => (8, bytes.len()),
            1 => (
                16,
                usize::try_from(u64::from_be_bytes(bytes.get(8..16)?.try_into().ok()?)).ok()?,
            ),
            _ => (8, n as usize),
        };
        let payload = bytes.get(start..len)?;
        if &bytes[4..8] == kind {
            return Some(payload);
        }
        bytes = bytes.get(len..)?;
    }
    None
}
pub fn profile(bytes: &[u8]) -> Option<&[u8]> {
    if bytes.get(4..8)? != b"jP  " {
        return None;
    }
    let colr = find(find(bytes, b"jp2h")?, b"colr")?;
    if !matches!(colr.first(), Some(2 | 3)) {
        return None;
    }
    colr.get(3..)
}
