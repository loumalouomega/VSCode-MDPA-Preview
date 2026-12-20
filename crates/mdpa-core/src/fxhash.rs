//! Small multiplicative hasher (FxHash-style) for integer keys built from mesh
//! data. SipHash, `HashMap`'s default, dominated the cost of the weld and face
//! maps; the keys here are not attacker-chosen in any way that matters.

use std::collections::{HashMap, HashSet};
use std::hash::{BuildHasherDefault, Hasher};

#[derive(Default, Clone, Copy)]
pub struct FxHasher(u64);

const SEED: u64 = 0x51_7c_c1_b7_27_22_0a_95;

impl FxHasher {
    #[inline]
    fn add(&mut self, v: u64) {
        self.0 = (self.0.rotate_left(5) ^ v).wrapping_mul(SEED);
    }
}

impl Hasher for FxHasher {
    #[inline]
    fn finish(&self) -> u64 {
        self.0
    }
    #[inline]
    fn write(&mut self, bytes: &[u8]) {
        let mut chunks = bytes.chunks_exact(8);
        for c in &mut chunks {
            self.add(u64::from_le_bytes([c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]]));
        }
        let rest = chunks.remainder();
        if rest.len() >= 4 {
            self.add(u32::from_le_bytes([rest[0], rest[1], rest[2], rest[3]]) as u64);
            for &b in &rest[4..] {
                self.add(b as u64);
            }
        } else {
            for &b in rest {
                self.add(b as u64);
            }
        }
    }
    #[inline]
    fn write_u8(&mut self, i: u8) {
        self.add(i as u64);
    }
    #[inline]
    fn write_u32(&mut self, i: u32) {
        self.add(i as u64);
    }
    #[inline]
    fn write_i32(&mut self, i: i32) {
        self.add(i as u32 as u64);
    }
    #[inline]
    fn write_u64(&mut self, i: u64) {
        self.add(i);
    }
    #[inline]
    fn write_usize(&mut self, i: usize) {
        self.add(i as u64);
    }
}

pub type FxBuild = BuildHasherDefault<FxHasher>;
pub type FxHashMap<K, V> = HashMap<K, V, FxBuild>;
pub type FxHashSet<K> = HashSet<K, FxBuild>;

/// Node-id to 0-based index lookup. Dense id spaces (the common 1..N Kratos
/// case) use a direct table; sparse/negative ids fall back to an FxHashMap.
/// Duplicate ids follow Map insertion semantics: the last row wins.
pub enum NodeIndex {
    Dense { min: i32, table: Vec<u32> },
    Sparse(FxHashMap<i32, u32>),
}

impl NodeIndex {
    pub fn new(ids: &[i32]) -> Self {
        if ids.is_empty() {
            return NodeIndex::Sparse(FxHashMap::with_capacity_and_hasher(0, Default::default()));
        }
        let mut min = i32::MAX;
        let mut max = i32::MIN;
        for &id in ids {
            if id < min { min = id; }
            if id > max { max = id; }
        }
        let span = (max as i64 - min as i64 + 1) as u64;
        if span <= (ids.len() as u64).saturating_mul(2).saturating_add(16) {
            let mut table = vec![u32::MAX; span as usize];
            for (i, &id) in ids.iter().enumerate() {
                table[(id as i64 - min as i64) as usize] = i as u32;
            }
            NodeIndex::Dense { min, table }
        } else {
            let mut map = FxHashMap::with_capacity_and_hasher(ids.len(), Default::default());
            for (i, &id) in ids.iter().enumerate() {
                map.insert(id, i as u32);
            }
            NodeIndex::Sparse(map)
        }
    }

    #[inline]
    pub fn get(&self, id: i32) -> Option<u32> {
        match self {
            NodeIndex::Dense { min, table } => {
                let rel = id as i64 - *min as i64;
                if rel < 0 || rel as usize >= table.len() {
                    return None;
                }
                let v = table[rel as usize];
                if v == u32::MAX { None } else { Some(v) }
            }
            NodeIndex::Sparse(map) => map.get(&id).copied(),
        }
    }
}
