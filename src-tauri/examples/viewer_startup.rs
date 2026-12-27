// Only the test executable drives the UI. The shipped app has no test switches.
use std::{
    process::exit,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};
use tauri::webview::PageLoadEvent;

const STEP: &str = include_str!("../../tests/startup-menu.js");

fn check(view: tauri::Webview) {
    let mut last = String::new();
    for _ in 0..120 {
        let (tx, rx) = mpsc::channel();
        if let Err(err) = view.eval_with_callback(STEP, move |result| {
            let _ = tx.send(result);
        }) {
            eprintln!("WebView evaluation failed: {err}");
            exit(1);
        }
        let Ok(value) = rx.recv_timeout(Duration::from_secs(10)) else {
            eprintln!("WebView stopped responding");
            exit(1);
        };
        if value != last {
            eprintln!("Startup: {value}");
            last = value;
        }
        if last == r#""ok""# {
            println!(
                "PASS: viewer open and close ({}/{})",
                std::env::consts::OS,
                std::env::consts::ARCH
            );
            exit(0);
        }
        thread::sleep(Duration::from_millis(250));
    }
    eprintln!("Menu test timed out: {last}");
    exit(1);
}

fn main() {
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(75));
        eprintln!("Startup test timed out");
        exit(1);
    });
    let started = AtomicBool::new(false);
    let builder = tauri::Builder::default().on_page_load(move |view, payload| {
        if view.label() == "main"
            && payload.event() == PageLoadEvent::Finished
            && !started.swap(true, Ordering::SeqCst)
        {
            let view = view.clone();
            thread::spawn(move || check(view));
        }
    });
    himotoku_lib::run_with(builder);
    eprintln!("Viewer closed before startup test finished");
    exit(1);
}
