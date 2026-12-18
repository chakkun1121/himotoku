// A dead WebKit process cannot display an in-page error. Leave recovery to
// the user so reopening the same image cannot cause an automatic crash loop.
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use webkit2gtk::{WebProcessTerminationReason as Reason, WebViewExt};

pub fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let target = window.clone();
    window.with_webview(move |webview| {
        webview
            .inner()
            .connect_web_process_terminated(move |_, reason| {
                let message = match reason {
                    Reason::TerminatedByApi => return,
                    Reason::ExceededMemoryLimit => "表示処理がメモリの上限を超えました。",
                    _ => "画像を表示する WebKit が異常終了しました。",
                };
                let memory = crate::memory::Memory::current();
                eprintln!(
                    "himotoku WebKit {reason:?} available_mib={} reserve_mib={}",
                    memory.available >> 20,
                    memory.reserve >> 20
                );
                let window = target.clone();
                let app = target.app_handle();
                app.dialog()
                    .message(format!(
                        "{message}\n未保存の編集は失われました。画面を読み込み直しますか？"
                    ))
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        "再読み込み".into(),
                        "終了".into(),
                    ))
                    .show(move |retry| {
                        if retry {
                            let _ = window.reload();
                        } else {
                            let _ = window.close();
                        }
                    });
            });
    })
}
