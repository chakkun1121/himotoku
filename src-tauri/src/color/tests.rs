use super::{srgb, ColorProfile, Transform};

#[test]
fn p3_to_srgb_keeps_alpha() {
    let p3 = ColorProfile::new_display_p3().encode().unwrap();
    let mut rgba = [180, 90, 80, 42];
    Transform::new(Some(&p3), 4, 8)
        .unwrap()
        .bytes(&mut rgba)
        .unwrap();
    assert!(rgba[0] > 180 && rgba[1] < 90 && rgba[2] < 80, "{rgba:?}");
    assert_eq!(rgba[3], 42);
}

#[test]
fn exported_srgb_is_an_identity() {
    assert!(matches!(
        Transform::new(Some(&srgb()), 4, 8).unwrap(),
        Transform::None
    ));
}
