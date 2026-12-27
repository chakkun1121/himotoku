use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::time::Duration;
use ureq::Agent;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
pub(super) fn fetch(
    tag: &str,
    url: &str,
    current: &str,
    output: &mut impl Write,
    cached: Option<&std::fs::File>,
) -> Result<(u64, String, bool)> {
    let agent: Agent = Agent::config_builder()
        .https_only(true)
        .timeout_global(Some(Duration::from_secs(180)))
        .user_agent(concat!("himotoku/", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let endpoint = format!("https://api.github.com/repos/chakkun1121/himotoku/releases/tags/{tag}");
    let raw = agent
        .get(&endpoint)
        .call()?
        .body_mut()
        .with_config()
        .limit(4 << 20)
        .read_to_vec()?;
    let release: Value = serde_json::from_slice(&raw)?;
    let (size, digest) = expected(&release, tag, url, current)?;
    if cached.is_some_and(|file| verify(file, &mut std::io::sink(), size, digest).is_ok()) {
        return Ok((size, digest.to_owned(), true));
    }
    let mut response = agent.get(url).call()?;
    verify(response.body_mut().as_reader(), output, size, digest)?;
    Ok((size, digest.to_owned(), false))
}

pub(super) fn expected<'a>(
    release: &'a Value,
    tag: &str,
    url: &str,
    current: &str,
) -> Result<(u64, &'a str)> {
    let next = semver::Version::parse(tag.strip_prefix('v').ok_or("invalid tag")?)?;
    let installed = semver::Version::parse(current)?;
    let beta = !installed.pre.is_empty();
    if next <= installed
        || next.pre.is_empty() == beta
        || release["tag_name"] != tag
        || release["draft"] != false
        || release["prerelease"] != beta
    {
        return Err("更新の版が一致しません".into());
    }
    let asset = release["assets"]
        .as_array()
        .and_then(|assets| {
            assets
                .iter()
                .find(|a| a["browser_download_url"] == url && a["state"] == "uploaded")
        })
        .ok_or("配布ファイルがありません")?;
    let size = asset["size"]
        .as_u64()
        .filter(|n| *n > 0)
        .ok_or("サイズ不明")?;
    let hash = asset["digest"]
        .as_str()
        .and_then(|s| s.strip_prefix("sha256:"))
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or("検証情報がありません")?;
    Ok((size, hash))
}

pub(super) fn verify(
    input: impl Read,
    output: &mut impl Write,
    size: u64,
    digest: &str,
) -> Result<()> {
    let mut reader = input.take(size.saturating_add(1));
    let mut hash = Sha256::new();
    let mut buf = [0; 65536];
    let mut written = 0;
    loop {
        let n = reader.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
        output.write_all(&buf[..n])?;
        written += n as u64;
    }
    let actual: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if written != size || actual != digest {
        return Err("更新ファイルを検証できませんでした".into());
    }
    Ok(())
}
