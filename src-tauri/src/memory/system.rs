use super::Memory;

impl Memory {
    #[cfg(target_os = "macos")]
    pub(super) fn capacity() -> (usize, usize) {
        // Keep one host port for the lifetime of the process, including repeated trim checks.
        static HOST: std::sync::OnceLock<libc::mach_port_t> = std::sync::OnceLock::new();
        let host = *HOST.get_or_init(|| unsafe { libc::mach_host_self() });
        let mut count = libc::HOST_VM_INFO64_COUNT;
        // SAFETY: vm_statistics64 is a zero-initializable C struct. The count is
        // the size in integer_t units, not bytes. Older kernels fill a prefix.
        let mut stats: libc::vm_statistics64 = unsafe { std::mem::zeroed() };
        let (page, pages, result) = unsafe {
            (
                libc::sysconf(libc::_SC_PAGESIZE),
                libc::sysconf(libc::_SC_PHYS_PAGES),
                libc::host_statistics64(
                    host,
                    libc::HOST_VM_INFO64,
                    std::ptr::addr_of_mut!(stats).cast(),
                    &mut count,
                ),
            )
        };
        if result != libc::KERN_SUCCESS || page <= 0 || pages <= 0 {
            return super::FALLBACK;
        }
        // Free includes speculative pages. Count only cleanable inactive file pages.
        let reusable = stats.inactive_count.min(stats.external_page_count);
        let free = stats.free_count as usize + reusable as usize;
        (
            free.saturating_mul(page as usize),
            (pages as usize).saturating_mul(page as usize),
        )
    }

    #[cfg(windows)]
    pub(super) fn capacity() -> (usize, usize) {
        use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        let mut status = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        // SAFETY: the buffer has the expected size and lives for the entire call.
        if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
            return super::FALLBACK;
        }
        let free = status.ullAvailPhys.min(status.ullAvailPageFile);
        (free as usize, status.ullTotalPhys as usize)
    }
}
