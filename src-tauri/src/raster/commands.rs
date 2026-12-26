use super::{
    Arc, Cache, Gallery, Ordering, Pixels, Progress, Region, Response, STORAGE_ERROR, Source,
    State, gallery,
};

#[tauri::command]
pub async fn dimensions(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
    progress: tauri::ipc::Channel<u8>,
    preview: tauri::ipc::Channel<Response>,
) -> Result<(u32, u32), String> {
    let generation = cache.1.fetch_add(1, Ordering::Relaxed) + 1;
    let status = Progress {
        percent: progress,
        preview,
        generation,
        active: &cache.1,
    };
    Ok(cache
        .with_progress(&gallery, source, Some(&status))?
        .dimensions())
}

// Use binary IPC rather than a JSON array of up to a million integers.
#[tauri::command]
pub async fn metadata_header(
    gallery: State<'_, Gallery>,
    source: Source,
) -> Result<Response, String> {
    use std::io::Read;
    let path = gallery::path(&gallery, source.id, source.index)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut bytes = Vec::new();
        std::fs::File::open(path)
            .and_then(|file| file.take(1 << 20).read_to_end(&mut bytes))
            .map_err(|e| e.to_string())?;
        Ok(Response::new(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn tile(
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    source: Source,
    region: Region,
) -> Result<Response, String> {
    let image = cache.load(&gallery, source)?;
    match image.tile(region) {
        Err(_) if matches!(image.as_ref(),Pixels::Large{bands,..} if bands.lock().is_ok_and(|mut b|b.invalidate_restored())) =>
        {
            cache
                .0
                .lock()
                .map_err(|_| STORAGE_ERROR)?
                .retain(|(_, v, _)| !Arc::ptr_eq(v, &image));
            cache
                .load(&gallery, source)?
                .tile(region)
                .map(Response::new)
        }
        result => result.map(Response::new),
    }
}
