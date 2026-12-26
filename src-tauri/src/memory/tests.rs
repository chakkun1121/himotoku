use super::*;

#[cfg(target_os = "linux")]
#[test]
fn webkit_headroom() {
    let mut mem = Memory {
        available: 1024 * MIB,
        reserve: 384 * MIB,
    };
    assert!(mem.tight_for_webkit());
    mem.available = 8192 * MIB;
    assert!(!mem.tight_for_webkit());
    mem.reserve = 4096 * MIB;
    mem.available = 3072 * MIB;
    assert!(mem.tight_for_webkit());
}
#[cfg(target_os = "macos")]
#[test]
fn macos_reports_system_memory() {
    let (available, total) = Memory::capacity();
    assert!(total > 2048 * MIB && available <= total);
}

#[test]
fn display_cache_reserves_headroom_and_caps_growth() {
    let tiles = |mib, mobile| {
        tile_capacity(
            Memory {
                available: mib * MIB,
                reserve: 1024 * MIB,
            },
            mobile,
        )
    };
    for mobile in [false, true] {
        assert_eq!(tiles(512, mobile), 0);
        assert_eq!(tiles(1663, mobile), 0);
        assert_eq!(tiles(1664, mobile), 16);
    }
    assert_eq!(tiles(5248, false), 128);
    assert_eq!(tiles(49152, false), 384);
    assert_eq!(tiles(49152, true), 48);
}

#[test]
fn android_decoder_uses_os_threshold_and_keeps_headroom() {
    let room = |free| Memory {
        available: free * MIB,
        reserve: 2048 * MIB,
    };
    assert_eq!(room(0).mobile_decode_budget(256 * MIB), 0);
    assert_eq!(room(380).mobile_decode_budget(256 * MIB), 0);
    assert_eq!(room(768).mobile_decode_budget(0), 0);
    assert!(room(512).mobile_decode_budget(256 * MIB) > 512 * 512 * 40);
    assert!(room(1280).mobile_decode_budget(256 * MIB) >= 4000 * 3000 * 48);
    assert!(room(1280).mobile_decode_budget(256 * MIB) < 1024 * MIB);
}

#[test]
fn ample_ram_and_sudden_pressure() {
    let high = Memory {
        available: 48 * 1024 * MIB,
        reserve: 4096 * MIB,
    };
    assert!(high.budget(0) > 24 * 1024 * MIB);
    let low = Memory {
        available: 128 * MIB,
        reserve: 1024 * MIB,
    };
    assert!(low.low());
    assert_eq!(low.budget(512 * MIB), 0);
    assert!(low.budget(2048 * MIB) < 2048 * MIB);
}
