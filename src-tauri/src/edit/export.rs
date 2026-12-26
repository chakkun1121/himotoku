use super::{
    Cache, DialogExt, Edit, Gallery, Layer, RgbaImage, State, gallery, paint_layer, validation,
    write_image,
};

#[tauri::command]
pub async fn export_scene(
    window: tauri::Window,
    gallery: State<'_, Gallery>,
    cache: State<'_, Cache>,
    layers: Vec<Layer>,
    edit: Edit,
    format: String,
    quality: u8,
) -> Result<bool, String> {
    let (width, height) = validation::validate(&layers, edit, &format)?;
    let Some(file) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("画像を保存")
        .set_file_name(format!("himotoku.{format}"))
        .add_filter("画像", &[&format])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut path = file.into_path().map_err(|e| e.to_string())?;
    if path.extension().is_none() {
        path.set_extension(&format);
    }
    let render = |edit: Edit| -> Result<RgbaImage, String> {
        let mut pixels = edit.buffer()?;
        for layer in &layers {
            if edit.angle == 0.
                && (i64::from(layer.x) >= edit.x + i64::from(edit.w)
                    || i64::from(layer.x.saturating_add(layer.w)) <= edit.x)
            {
                continue;
            }
            let src = cache.load(&gallery, layer.source)?;
            src.read(|view| {
                paint_layer(
                    &mut pixels,
                    view,
                    layer,
                    edit,
                    (width as f64 / 2., height as f64 / 2.),
                )
            })?;
        }
        Ok(pixels)
    };
    if path.exists() {
        return Err("別のファイル名を指定してください".into());
    }
    let sources = layers
        .iter()
        .map(|l| gallery::path(&gallery, l.source.id, l.source.index))
        .collect::<Result<Vec<_>, _>>()?;
    let tags = crate::export_tags::Tags::read(&sources).map_err(|e| e.to_string())?;
    let mut file = tempfile::Builder::new()
        .suffix(&format!(".{format}"))
        .tempfile_in(path.parent().ok_or("保存先が不正です")?)
        .map_err(|e| e.to_string())?;
    write_image(&tags, file.as_file_mut(), edit, &format, quality, render)?;
    tags.publish(file, &path, &format)
        .map_err(|e| e.to_string())?;
    Ok(true)
}
