use super::*;

#[test]
fn trim_keeps_the_displayed_image() {
    let cache = Cache::default();
    for id in [1, 2, 3] {
        cache.0.lock().unwrap().push_back((
            Source { id, index: 0 },
            Arc::new(Pixels::Memory(DynamicImage::new_rgb8(2, 2))),
            None,
        ));
    }
    cache.request_trim();
    assert!(cache.2.load(Ordering::Acquire));
    assert_eq!(cache.reclaim(false), Some(false));
    let kept = cache.0.lock().unwrap();
    assert_eq!(kept.len(), 1);
    assert_eq!(kept.front().unwrap().0.id, 1);
}
#[test]
fn right_edge_and_overflow() {
    let mut image = image::RgbImage::new(200001, 2);
    image.put_pixel(200000, 1, image::Rgb([24, 34, 56]));
    let img = DynamicImage::ImageRgb8(image);
    assert_eq!(
        sample(
            &img,
            Region {
                x: 200000,
                y: 1,
                w: 1,
                h: 1,
                step: 1
            }
        )
        .unwrap(),
        [24, 34, 56, 255]
    );
    assert!(
        sample(
            &img,
            Region {
                x: u32::MAX,
                y: 0,
                w: 1,
                h: 1,
                step: 1
            }
        )
        .is_err()
    );
}
