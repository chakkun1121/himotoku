// A dead WebKit process cannot display an in-page error. Leave recovery to
// the user so reopening the same image cannot cause an automatic crash loop.
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use webkit2gtk::{
    HardwareAccelerationPolicy, SettingsExt, WebProcessTerminationReason as Reason, WebViewExt,
};

mod diagnostics;
use diagnostics::{oom_count, oom_note};

pub fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let target = window.clone();
    let software =
        crate::renderer::configure(&window.app_handle().config().identifier, None).unwrap_or(false);
    window.with_webview(move |webview| {
        if software {
            if let Some(settings) = webview.inner().settings() {
                settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
            }
        }
        let previous=std::cell::Cell::new(oom_count());
        webview
            .inner()
            .connect_web_process_terminated(move |_, reason| {
                let message = match reason {
                    Reason::TerminatedByApi => return,
                    Reason::ExceededMemoryLimit => "表示処理がメモリの上限を超えました。",
                    _ => "画像を表示する WebKit が異常終了しました。",
                };
                let current=oom_count();
                let start=previous.replace(current);
                let note=if reason==Reason::Crashed {oom_note(start,current)} else {""};
                let memory = crate::memory::Memory::current();
                eprintln!(
                    "himotoku WebKit {reason:?} available_mib={} reserve_mib={} cgroup_oom_kill={start:?}->{current:?} dmabuf_override={:?}",
                    memory.available >> 20,
                    memory.reserve >> 20, std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER")
                );
                let window = target.clone();
                let app = target.app_handle();
                app.dialog()
                    .message(format!(
                        "{message}{note}\n未保存の編集は失われました。軽量描画で画面を読み込み直しますか？次回の起動時も軽量描画を使います。"
                    ))
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        "軽量描画で再読み込み".into(),
                        "終了".into(),
                    ))
                    .show(move |retry| {
                        if retry {
                            // Save before reloading so the settings panel reads the new choice.
                            let app = window.app_handle();
                            if let Err(err) = crate::renderer::configure(&app.config().identifier, Some(true)) {
                                eprintln!("himotoku: 軽量描画の設定を保存できませんでした: {err}");
                                app.dialog()
                                    .message(format!("軽量描画の設定を保存できませんでした。今回はこの画面だけに適用します。\n{err}"))
                                    .kind(MessageDialogKind::Warning)
                                    .show(|_| {});
                            }
                            let _ = window.with_webview(move |view| {
                                let web = view.inner();
                                if let Some(settings) = web.settings() {
                                    settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
                                }
                                web.reload();
                            });
                        } else {
                            let _ = window.close();
                        }
                    });
            });
    })
}
