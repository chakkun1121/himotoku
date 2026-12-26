use super::{Arc, Cache, Gallery, Path, Pixels, Progress, Source, decode, gallery, history};

impl Cache {
    pub fn retain(&self, source: Source, path: &Path) {
        let image = self.0.lock().ok().and_then(|items| {
            items
                .iter()
                .find(|(s, _, _)| *s == source)
                .map(|(_, v, _)| v.clone())
        });
        if let Some(Pixels::Large { bands, small, .. }) = image.as_deref() {
            if let Ok(mut store) = bands.lock() {
                store.retain(path, small)
            }
        }
    }
    pub fn load(&self, gallery: &Gallery, source: Source) -> Result<Arc<Pixels>, String> {
        self.with_progress(gallery, source, None)
    }
    pub(super) fn with_progress(
        &self,
        gallery: &Gallery,
        source: Source,
        progress: Option<&Progress>,
    ) -> Result<Arc<Pixels>, String> {
        // Serialize misses so concurrent tile requests don't decode the same scroll twice.
        let mut items = self.0.lock().map_err(|_| "画像を取得できません")?;
        if let Some(i) = items
            .iter()
            .position(|(key, _, _)| key == &source && progress.is_none())
        {
            let entry = items.remove(i).ok_or("画像がありません")?;
            let result = entry.1.clone();
            items.push_front(entry);
            return Ok(result);
        }
        let path = gallery::path(gallery, source.id, source.index)?;
        // Gallery IDs change on each open. Reuse a warm decode only after
        // validating the original, including when reopening the same ID.
        let identity = history::Entry::source(&path);
        if identity.is_some() {
            if let Some(i) = items.iter().position(|(_, _, id)| *id == identity) {
                let (_, image, id) = items.remove(i).ok_or("画像がありません")?;
                items.retain(|(s, _, _)| *s != source);
                items.push_front((source, image.clone(), id));
                return Ok(image);
            }
        }
        items.retain(|(s, _, _)| *s != source);
        // Limit only retained, inactive buffers. The active image has no pixel ceiling.
        while items.iter().map(|(_, v, _)| v.len()).sum::<usize>() > 192 * 1024 * 1024
            || items.len() >= 8
        {
            items.pop_back();
        }
        // Android can only display one local source at once. Release previous
        // decodes before checking headroom, not after allocating the next one.
        #[cfg(target_os = "android")]
        items.clear();
        let image = Arc::new(decode(&path, progress)?);
        items.push_front((source, image.clone(), identity));
        Ok(image)
    }
}
