use super::*;
#[cfg(desktop)]
pub(crate) mod preferences;
pub(super) fn configure(app: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    let app = app
        .manage(raster::Cache::default())
        .setup(|app| {
            if let Ok(dir) = app.path().app_cache_dir() {
                blocks::history::init(dir);
            }
            #[cfg(target_os = "android")]
            gallery::CACHE_DIR.set(app.path().app_cache_dir()?).ok();
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                pinch::install(&window)?;
                recovery::install(&window)?;
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                handle.state::<raster::Cache>().watch(|| {
                    #[cfg(desktop)]
                    let _ = tauri::Emitter::emit(&handle, "iiif-trim", ());
                });
            });
            Ok(())
        })
        .manage(gallery::Gallery::default());
    #[cfg(target_os = "android")]
    let app = app.invoke_handler(tauri::generate_handler![
        gallery::mobile_source,
        gallery::mobile_release,
        gallery::mobile_history,
        memory::mobile_memory,
        memory::tile_budget,
        raster::commands::metadata_header,
        blocks::history::image_digest,
        blocks::history::clear_image_cache,
        raster::commands::dimensions,
        raster::commands::tile
    ]);
    #[cfg(desktop)]
    let app = app
        .plugin(tauri_plugin_dialog::init())
        .manage(download::Download::default())
        .manage(align::Alignment::default())
        .on_window_event(gallery::on_window_event)
        .invoke_handler(tauri::generate_handler![
            #[cfg(target_os = "linux")]
            renderer::software_rendering,
            gallery::info::image_info,
            metadata::image_tags,
            memory::tile_budget,
            gallery::info::remember_source,
            gallery::info::forget_source,
            links::launch_url,
            preferences::preferences,
            updates::update_suffix,
            updates::open_release,
            #[cfg(windows)]
            updates::windows::background_updates,
            #[cfg(windows)]
            updates::windows::unrestricted_network,
            #[cfg(windows)]
            updates::windows::restart_updated,
            links::open_help,
            download::begin_download,
            download::write_chunk,
            download::finish_download,
            gallery::open::open_gallery,
            raster::commands::metadata_header,
            blocks::history::image_digest,
            blocks::history::clear_image_cache,
            raster::commands::dimensions,
            edit::dimensions::sizes,
            align::align,
            align::cancel_align,
            edit::trim::auto_trim,
            edit::export::export_scene,
            raster::commands::tile
        ]);
    app
}
