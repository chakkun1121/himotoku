use super::*;
#[test]
fn installed_and_portable_targets() {
    for (os, arch, beta, installed, asset) in [
        ("windows", "x86_64", false, true, "windows-x64-setup.exe"),
        ("windows", "aarch64", true, false, "windows-arm64.exe"),
        ("linux", "x86_64", true, false, "linux-amd64.AppImage"),
        ("linux", "aarch64", false, false, "arm64.AppImage"),
        ("macos", "aarch64", false, false, "macos-universal.zip"),
    ] {
        assert_eq!(suffix(os, arch, beta, installed).unwrap(), asset);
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

#[test]
fn verify_before_launch() {
    use installer::{expected, verify};
    let hash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    let release = serde_json::json!({"tag_name":"v1.2.0-beta.11","prerelease":true,"draft":false,
        "assets":[{"state":"uploaded","browser_download_url":"setup","size":3,"digest":format!("sha256:{hash}")}]});
    let tag = "v1.2.0-beta.11";
    assert_eq!(
        expected(&release, tag, "setup", "1.2.0-beta.9").unwrap(),
        (3, hash)
    );
    for current in ["1.2.0-beta.11", "1.2.0-beta.12", "1.1.0"] {
        assert!(expected(&release, tag, "setup", current).is_err());
    }
    assert!(expected(&release, tag, "other", "1.2.0-beta.9").is_err());
    for data in ["ab", "abc", "abcx", "xyz"] {
        assert_eq!(
            verify(data.as_bytes(), &mut Vec::new(), 3, hash).is_ok(),
            data == "abc"
        );
    }
}

#[test]
#[ignore = "Downloads an official installer without executing it"]
fn live_setup() {
    let tag = "v1.2.0-beta.7";
    let url = download_url(tag, true, "windows-x64-setup.exe").unwrap();
    let mut cache = tempfile::NamedTempFile::new().unwrap();
    let (_, _, reused) = installer::fetch(tag, &url, "1.2.0-beta.6", &mut cache, None).unwrap();
    assert!(!reused);
    let pinned = cache.reopen().unwrap();
    let mut output = Vec::new();
    let (_, _, reused) =
        installer::fetch(tag, &url, "1.2.0-beta.6", &mut output, Some(&pinned)).unwrap();
    assert!(reused && output.is_empty());
}
