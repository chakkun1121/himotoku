use super::{GenericImageView, Pixels, View};
impl GenericImageView for View<'_> {
    type Pixel = image::Rgba<u8>;
    fn dimensions(&self) -> (u32, u32) {
        self.image.dimensions()
    }
    fn get_pixel(&self, x: u32, y: u32) -> Self::Pixel {
        if let Pixels::Mapped(img) = self.image {
            return img.pixel(x, y);
        }
        if let Pixels::Memory(img) = self.image {
            return img.get_pixel(x, y);
        }
        if self.error.borrow().is_none() {
            if let Some(jp2) = &self.jp2 {
                match jp2.borrow_mut().pixel(x, y) {
                    Ok(p) => return p,
                    Err(e) => *self.error.borrow_mut() = Some(e),
                }
            }
            if let Some(tiff) = &self.tiff {
                match tiff.borrow_mut().pixel(x, y) {
                    Ok(p) => return p,
                    Err(e) => *self.error.borrow_mut() = Some(e),
                }
            }
            if let Some(bands) = &self.bands {
                match bands.borrow_mut().pixel(x as usize, y as usize) {
                    Ok(p) => return p,
                    Err(e) => *self.error.borrow_mut() = Some(e),
                }
            }
        }
        image::Rgba([0; 4])
    }
}
