// WebKit reports both external SIGKILL and internal crashes as Crashed.
// A cgroup may contain other processes. Report its OOM events as context only.
pub(super) fn oom_count() -> Option<u64> {
    let group = std::fs::read_to_string("/proc/self/cgroup").ok()?;
    let path = group.lines().find_map(|l| l.strip_prefix("0::/"))?;
    let dir = std::path::Path::new("/sys/fs/cgroup").join(path);
    let events = std::fs::read_to_string(dir.join("memory.events")).ok()?;
    events
        .lines()
        .find_map(|line| line.strip_prefix("oom_kill ")?.parse().ok())
}

pub(super) fn oom_note(start: Option<u64>, end: Option<u64>) -> &'static str {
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

#[test]
fn crash_diagnostics_require_comparable_counters() {
    assert_eq!(oom_note(None, Some(1)), "");
    assert_eq!(oom_note(Some(3), Some(0)), "");
    assert!(oom_note(Some(2), Some(2)).contains("記録はありません"));
    assert!(oom_note(Some(2), Some(3)).contains("強制終了がありました"));
}
