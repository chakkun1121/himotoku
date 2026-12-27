use super::{
    GenericImageView, Pixels, RefCell, Region, STORAGE_ERROR, View, sample, tiff_view, validate,
};

impl Pixels {
    pub fn dimensions(&self) -> (u32, u32) {
        match self {
            Self::Memory(img) => img.dimensions(),
            Self::Mapped(img) => img.size,
            Self::Jp2 { size, .. } | Self::Tiff { size, .. } => *size,
            Self::Large { w, h, .. } => (*w, *h),
        }
    }
    pub(super) fn len(&self) -> usize {
        match self {
            Self::Memory(img) => img.as_bytes().len(),
            Self::Tiff { .. } => tiff_view::CACHE,
            Self::Jp2 { .. } => crate::jp2::CACHE,
            Self::Mapped(_) | Self::Large { .. } => usize::MAX / 16,
        }
    }
    pub fn read<T>(&self, f: impl FnOnce(&View) -> T) -> Result<T, String> {
        let bands = match self {
            Self::Mapped(_) | Self::Memory(_) | Self::Jp2 { .. } | Self::Tiff { .. } => None,
            Self::Large { bands, .. } => {
                Some(RefCell::new(bands.lock().map_err(|_| STORAGE_ERROR)?))
            }
        };
        let view = View {
            image: self,
            jp2: if let Self::Jp2 { data, .. } = self {
                Some(RefCell::new(data.lock().map_err(|_| STORAGE_ERROR)?))
            } else {
                None
            },
            tiff: if let Self::Tiff { data, .. } = self {
                Some(RefCell::new(data.lock().map_err(|_| STORAGE_ERROR)?))
            } else {
                None
            },
            bands,
            error: RefCell::new(None),
        };
        let result = f(&view);
        match view.error.into_inner() {
            Some(e) => Err(e),
            None => Ok(result),
        }
    }

    pub(super) fn tile(&self, mut r: Region) -> Result<Vec<u8>, String> {
        if let Self::Jp2 { size, data } = self {
            validate(*size, r)?;
            return data
                .lock()
                .map_err(|_| STORAGE_ERROR)?
                .tile(r.x, r.y, r.w, r.h, r.step);
        }
        if let Self::Large { small, step, .. }
        | Self::Mapped(crate::jxl::Mapped { small, step, .. }) = self
        {
            if r.step >= *step && r.x % step == 0 && r.y % step == 0 {
                r.x /= step;
                r.y /= step;
                r.step /= step;
                return sample(small, r);
            }
        }
        self.read(|v| sample(v, r))?
    }
}
