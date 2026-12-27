use std::collections::VecDeque;
type Key = [u32; 5];

#[derive(Default)]
pub(super) struct Recent {
    entries: VecDeque<(Key, Vec<u8>)>,
    bytes: usize,
}

impl Recent {
    // Keep a short history beyond the WebView cache. Never keep more than
    // 1/16 of the current decoder budget, including when that budget shrinks.
    pub fn lookup(&mut self, key: Key, budget: usize) -> Option<Vec<u8>> {
        self.shrink(budget);
        let i = self.entries.iter().position(|e| e.0 == key)?;
        let entry = self.entries.remove(i)?;
        let result = entry.1.clone();
        self.entries.push_front(entry);
        Some(result)
    }

    pub fn insert(&mut self, key: Key, data: &[u8], budget: usize) {
        if data.len() > budget {
            return;
        }
        self.bytes += data.len();
        self.entries.push_front((key, data.to_vec()));
        self.shrink(budget)
    }

    fn shrink(&mut self, budget: usize) {
        while self.bytes > budget || self.entries.len() > 128 {
            let Some((_, bytes)) = self.entries.pop_back() else {
                break;
            };
            self.bytes -= bytes.len();
        }
    }
}

#[test]
fn scroll_back_and_memory_pressure() {
    let mut cache = Recent::default();
    cache.insert([1; 5], &[1, 2], 4);
    cache.insert([2; 5], &[3, 4], 4);
    assert_eq!(cache.lookup([1; 5], 4).unwrap(), [1, 2]);
    cache.insert([3; 5], &[5, 6], 4);
    assert!(cache.lookup([2; 5], 4).is_none());
    assert!(cache.lookup([1, 1, 1, 1, 2], 4).is_none());
    assert!(cache.lookup([1; 5], 0).is_none());
    assert_eq!(cache.bytes, 0);
}
