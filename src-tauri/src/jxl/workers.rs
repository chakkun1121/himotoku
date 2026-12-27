use jxl::{
    api::{JxlParallelRunner, JxlParallelRunnerFun},
    error::Result,
};
use std::thread;

pub(super) struct Workers(pub usize);

impl Workers {
    pub fn for_image(w: u32, h: u32, budget: u64) -> Self {
        let cores = thread::available_parallelism().map_or(1, usize::from);
        let limit = match budget >> 20 {
            0..192 => 1,
            192..384 => 2,
            384..768 => 3,
            _ => 4,
        };
        Self(if u64::from(w) * u64::from(h) < 1_000_000 {
            1
        } else {
            cores.min(limit)
        })
    }
}

impl JxlParallelRunner for Workers {
    fn num_threads(&self) -> usize {
        self.0
    }

    // jxl's run_ordered distributes groups across these workers. Keep the
    // caller busy and run a lane locally if Android refuses a thread.
    fn run(&mut self, num: usize, fun: &JxlParallelRunnerFun<'_>) -> Result<()> {
        let lanes = num.min(self.0);
        if lanes <= 1 {
            return (0..num).try_for_each(fun);
        }
        thread::scope(|scope| {
            let lane = |start| (start..num).step_by(lanes).try_for_each(fun);
            let mut jobs = Vec::new();
            for i in 1..lanes {
                match thread::Builder::new().spawn_scoped(scope, move || lane(i)) {
                    Ok(job) => jobs.push(job),
                    Err(_) => lane(i)?,
                }
            }
            lane(0)?;
            for job in jobs {
                job.join()
                    .unwrap_or_else(|e| std::panic::resume_unwind(e))?;
            }
            Ok(())
        })
    }
}

#[test]
fn bounded_parallelism() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    assert_eq!(Workers::for_image(5000, 5000, 128 << 20).0, 1);
    assert_eq!(Workers::for_image(64, 64, u64::MAX).0, 1);
    assert!(Workers::for_image(5000, 5000, u64::MAX).0 <= 4);
    let hits = [const { AtomicUsize::new(0) }; 37];
    Workers(3)
        .run(hits.len(), &|i| {
            hits[i].fetch_add(1, Ordering::Relaxed);
            Ok(())
        })
        .unwrap();
    assert!(hits.iter().all(|v| v.load(Ordering::Relaxed) == 1));
}
