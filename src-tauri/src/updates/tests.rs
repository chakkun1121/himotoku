
use super::*;
#[test]
fn installed_and_portable_targets() {
    for (os, arch, beta, exe, asset) in [
        (
            "windows",
            "x86_64",
            false,
            "himotoku.exe",
            "windows-x64-setup.exe",
        ),
        (
            "windows",
            "aarch64",
            true,
            "himotoku-beta-v1.2.0-beta.1-windows-arm64.exe",
            "windows-arm64.exe",
        ),
        ("linux", "x86_64", true, "", "linux-amd64.AppImage"),
        ("linux", "aarch64", false, "", "arm64.AppImage"),
        ("macos", "aarch64", false, "", "macos-universal.zip"),
    ] {
        assert_eq!(suffix(os, arch, beta, exe).unwrap(), asset);
    }
}

#[test]
fn only_fixed_release_paths() {
    assert!(
        download_url("v1.2.0", false, "amd64.AppImage")
            .unwrap()
            .ends_with("/v1.2.0/himotoku-amd64.AppImage")
    );
    assert!(
        download_url("v1.2.0-beta.4", true, "linux-arm64.AppImage")
            .unwrap()
            .ends_with("/v1.2.0-beta.4/himotoku-beta-v1.2.0-beta.4-linux-arm64.AppImage")
    );
    for (tag, beta) in [
        ("v1.2.0-beta.4", false),
        ("v1.2.0", true),
        ("v1.2.0/../evil", false),
        ("v1.2.0-beta.4?x", true),
    ] {
        assert!(download_url(tag, beta, "test").is_err());
    }
}
