// A dead WebKit process cannot display an in-page error. Leave recovery to
// the user so reopening the same image cannot cause an automatic crash loop.
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use webkit2gtk::{
    HardwareAccelerationPolicy, SettingsExt, WebProcessTerminationReason as Reason, WebViewExt,
};

// WebKit reports both external SIGKILL and internal crashes as Crashed.
// A cgroup may contain other processes. Report its OOM events as context only.
fn oom_count() -> Option<u64> {
    let group = std::fs::read_to_string("/proc/self/cgroup").ok()?;
    let path = group.lines().find_map(|l| l.strip_prefix("0::/"))?;
    let dir = std::path::Path::new("/sys/fs/cgroup").join(path);
    let events = std::fs::read_to_string(dir.join("memory.events")).ok()?;
    events
        .lines()
        .find_map(|line| line.strip_prefix("oom_kill ")?.parse().ok())
}

fn oom_note(start: Option<u64>, end: Option<u64>) -> &'static str {
    match start.zip(end) {
        Some((a, b)) if b > a => {
            "この間に同じプロセスグループでメモリ不足による強制終了がありました。"
        }
        Some((a, b)) if b == a => {
            "同じプロセスグループにカーネルのメモリ不足による強制終了の記録はありません。"
        }
        _ => "",
    }
}

pub fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let target = window.clone();
    window.with_webview(move |webview| {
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
                        "{message}{note}\n未保存の編集は失われました。ハードウェア描画を無効にして画面を読み込み直しますか？"
                    ))
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        "軽量描画で再読み込み".into(),
                        "終了".into(),
                    ))
                    .show(move |retry| {
                        if retry {
                            // Keep the fallback local to this WebView, without
                            // changing the environment or other open windows.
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

#[test]
fn crash_diagnostics_require_comparable_counters() {
    assert_eq!(oom_note(None, Some(1)), "");
    assert_eq!(oom_note(Some(3), Some(0)), "");
    assert!(oom_note(Some(2), Some(2)).contains("記録はありません"));
    assert!(oom_note(Some(2), Some(3)).contains("強制終了がありました"));
}
