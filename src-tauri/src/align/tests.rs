use super::*;
#[test]
fn detects_known_seam() {
    let src = GrayImage::from_fn(360, 200, |x, y| {
        Luma([((x * 43 + y * 17 + x * y * 29) % 251) as u8])
    });
    let l = image::imageops::crop_imm(&src, 0, 0, 200, 200).to_image();
    let r = image::imageops::crop_imm(&src, 160, 0, 200, 200).to_image();
    assert_eq!(estimate(&l, &r, Band::detect(&l)), (40, 0));
}

#[test]
fn rulers_cannot_override_the_artwork() {
    // The artwork overlaps by 40 px with a 2 px vertical shift. The two
    // measuring strips are locked to the camera and suggest a false seam.
    let make = |dx: u32, dy: u32| {
        GrayImage::from_fn(200, 400, |x, y| {
            if !(40..360).contains(&y) {
                return Luma([if (x % 8) < 6 { 255 } else { 0 }]);
            }
            let (x, y) = (x + dx, y + dy);
            Luma([110 + ((x * 43 + y * 17 + x * y * 29) % 251 / 11) as u8])
        })
    };
    let left = make(0, 2);
    let right = make(160, 0);
    // The centre pass must still work if the strips go undetected.
    assert_eq!(
        estimate(&left, &right, Band { start: 0, end: 400 }),
        (40, 2)
    );
    assert_eq!(
        estimate(
            &left,
            &right,
            Band::detect(&left).common(Band::detect(&right))
        ),
        (40, 2)
    );
    let mut single = left.clone();
    for y in 0..40 {
        for x in 0..200 {
            single.put_pixel(x, y, Luma([255]))
        }
    }
    let band = Band::detect(&single);
    assert_eq!(band.start, 0);
    assert!(band.end <= 360);
    assert_eq!(single.dimensions(), (200, 400));
}
#[test]
fn short_faded_ruler_and_odd_seam() {
    let make = |dx: u32, dy: u32| {
        GrayImage::from_fn(420, 400, |x, y| {
            if (348..360).contains(&y) && (110..260).contains(&x) {
                return Luma([if x % 8 == 0 { 125 } else { 155 }]);
            }
            let (x, y) = (x + dx, y + dy);
            Luma([((x * 43 + y * 17 + x * y * 29) % 65521 >> 8) as u8])
        })
    };
    let l = make(0, 3);
    let r = make(347, 0);
    let band = Band::detect(&l).common(Band::detect(&r));
    assert!(band.end <= 348);
    assert_eq!(estimate(&l, &r, band), (73, 3));
}

#[test]
fn artwork_without_ticks_keeps_the_full_height() {
    let scene = GrayImage::from_fn(420, 400, |x, y| {
        Luma([if (130..180).contains(&y) && x % 8 < 2 {
            0
        } else {
            225
        }])
    });
    let band = Band::detect(&scene);
    assert_eq!((band.start, band.end), (0, 400));
    let mut flipped = image::imageops::flip_vertical(&scene);
    for y in 10..18 {
        for x in 0..420 {
            if x % 8 < 2 {
                flipped.put_pixel(x, y, Luma([0]))
            }
        }
    }
    let top = Band::detect(&flipped);
    assert!(top.start >= 18);
    assert_eq!(top.end, 400);
}
