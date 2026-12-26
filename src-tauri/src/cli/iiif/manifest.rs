use super::{Agent, Image, Result, Url, Value, dimension, get, id, info, items, url};

fn metadata(agent: &Agent, root: &Url) -> Result<Value> {
    Ok(serde_json::from_slice(&get(agent, root, 16 << 20)?)?)
}

pub(super) fn images(agent: &Agent, root: &Url) -> Result<Vec<Image>> {
    let doc = metadata(agent, root)?;
    if doc["width"].is_number() && doc["items"].is_null() {
        return Ok(vec![Image::parse(&doc, root)?]);
    }
    let canvases = items(&doc["items"]).iter().chain(
        items(&doc["sequences"])
            .iter()
            .flat_map(|s| items(&s["canvases"])),
    );
    let mut images = Vec::new();
    for canvas in canvases {
        let annotations = items(&canvas["images"]).iter().chain(
            items(&canvas["items"])
                .iter()
                .flat_map(|p| items(&p["items"])),
        );
        let (body, service) = annotations
            .flat_map(|a| items(a.get("body").unwrap_or(&a["resource"])))
            .find_map(|body| {
                items(&body["service"])
                    .iter()
                    .find(|s| id(s).is_some())
                    .map(|s| (body, s))
            })
            .ok_or_else(|| format!("{} ページ目の画像サービスがありません", images.len() + 1))?;
        let base = id(service)
            .unwrap()
            .trim_end_matches('/')
            .trim_end_matches("/info.json");
        let info_url = url(root, &format!("{base}/info.json"))?;
        let info = if info::flexible(service)
            && id(body).is_some_and(|s| s.starts_with(&format!("{base}/full/full/0/")))
            && dimension(&body["width"]).is_some()
            && dimension(&body["height"]).is_some()
        {
            let mut info = service.clone();
            info["width"] = body["width"].clone();
            info["height"] = body["height"].clone();
            info["id"] = Value::String(url(root, base)?.to_string());
            info
        } else {
            metadata(agent, &info_url)?
        };
        images.push(Image::parse(&info, &info_url)?);
    }
    if images.is_empty() {
        return Err("IIIF の画像がありません".into());
    }
    Ok(images)
}
