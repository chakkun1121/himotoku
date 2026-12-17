// WebKitGTK can zoom the whole page before a wheel event reaches JavaScript.
// Consume the native trackpad sequence, leaving touchscreen input to Pointer Events.
use gtk::{
    gdk,
    glib::Propagation,
    prelude::{WidgetExt, WidgetExtManual},
};
use std::cell::Cell;

pub fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let target = window.clone();
    window.with_webview(move |webview| {
        let view = webview.inner();
        view.add_events(gdk::EventMask::TOUCHPAD_GESTURE_MASK);
        let previous = Cell::new(1.0);
        view.connect_event(move |_, event| {
            let Some(pinch) = event.downcast_ref::<gdk::EventTouchpadPinch>() else {
                return Propagation::Proceed;
            };
            // GDK provides the absolute scale since BEGIN, not a per-event factor.
            let phase = pinch.as_ref().phase as gdk::ffi::GdkTouchpadGesturePhase;
            let (x, y) = pinch.position();
            let scale = pinch.scale();
            if phase == gdk::ffi::GDK_TOUCHPAD_GESTURE_PHASE_UPDATE && scale.is_finite() && scale > 0.0
            {
                let factor = scale / previous.replace(scale);
                if x.is_finite() && y.is_finite() && factor.is_finite() && factor != 1.0 {
                    let _ = target.eval(format!(
                        "window.dispatchEvent(new CustomEvent('himotoku-pinch',{{detail:[{factor},{x},{y}]}}))"
                    ));
                }
            } else {
                previous.set(1.0);
            }
            Propagation::Stop
        });
    })
}
