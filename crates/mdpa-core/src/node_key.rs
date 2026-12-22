//! Lookup table for mesh facets: edges, triangles and quads named by up to four
//! node numbers.
//!
//! The facet walks (skin, display, normals, writers, defects) look every face of
//! every cell up once, and a scattering hash makes each of those a cache miss.
//! Neighbouring cells name neighbouring nodes, so here the chain head is a small
//! linear combination of the node numbers instead: consecutive lookups land close
//! together, and so do the entries, which are stored in first-seen order. Every
//! node of the key takes part, so a hub node does not collect one long chain.

/// Filler for the unused slots of a key.
pub const PAD: u32 = u32::MAX;
const NONE: u32 = u32::MAX;

pub type NodeKey = [u32; 4];

#[inline]
fn order(a: &mut i32, b: &mut i32) {
    let (lo, hi) = ((*a).min(*b), (*a).max(*b));
    *a = lo;
    *b = hi;
}

/// Order-independent key of an edge, triangle or quad (at most four nodes are read).
#[inline]
pub fn facet_key(nodes: &[i32]) -> NodeKey {
    match *nodes {
        [mut a, mut b, mut c] => {
            order(&mut a, &mut b);
            order(&mut b, &mut c);
            order(&mut a, &mut b);
            [a as u32, b as u32, c as u32, PAD]
        }
        [mut a, mut b, mut c, mut d, ..] => {
            order(&mut a, &mut b);
            order(&mut c, &mut d);
            order(&mut a, &mut c);
            order(&mut b, &mut d);
            order(&mut b, &mut c);
            [a as u32, b as u32, c as u32, d as u32]
        }
        [mut a, mut b] => {
            order(&mut a, &mut b);
            [a as u32, b as u32, PAD, PAD]
        }
        [a] => [a as u32, PAD, PAD, PAD],
        [] => [PAD; 4],
    }
}

/// `facet_key` for node positions rather than ids.
#[inline]
pub fn facet_key_u32(nodes: &[u32]) -> NodeKey {
    let mut ids = [0i32; 4];
    let n = nodes.len().min(4);
    for (d, s) in ids.iter_mut().zip(nodes) {
        *d = *s as i32;
    }
    facet_key(&ids[..n])
}

struct Entry {
    key: NodeKey,
    next: u32,
}

/// Map from a `NodeKey` to its position in first-insertion order. Values live in
/// the caller's own arrays, indexed by that position.
#[derive(Default)]
pub struct NodeKeyTable {
    /// Power-of-two length, or empty.
    heads: Vec<u32>,
    entries: Vec<Entry>,
}

impl NodeKeyTable {
    pub fn with_capacity(n: usize) -> Self {
        let mut t = Self::default();
        t.reserve(n);
        t
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Make room for `extra` more keys. Worth calling: it avoids the doubling
    /// copies that exhaust wasm32 memory on large meshes.
    pub fn reserve(&mut self, extra: usize) {
        self.entries.reserve_exact(extra);
        let want = self.entries.len() + extra;
        if want > self.heads.len() {
            self.rebuild_heads(want);
        }
    }

    #[inline]
    fn slot(mask: usize, key: &NodeKey) -> usize {
        let h = key[0].wrapping_mul(7).wrapping_add(key[1].wrapping_mul(3)).wrapping_add(key[2]);
        h as usize & mask
    }

    #[cold]
    fn rebuild_heads(&mut self, want: usize) {
        let len = want.max(1024).next_power_of_two();
        self.heads = Vec::new();
        self.heads = vec![NONE; len];
        for (i, e) in self.entries.iter_mut().enumerate() {
            let h = &mut self.heads[Self::slot(len - 1, &e.key)];
            e.next = *h;
            *h = i as u32;
        }
    }

    #[inline]
    pub fn get(&self, key: &NodeKey) -> Option<u32> {
        if self.entries.is_empty() {
            return None;
        }
        let mut i = self.heads[Self::slot(self.heads.len() - 1, key)];
        while i != NONE {
            let e = &self.entries[i as usize];
            if e.key == *key {
                return Some(i);
            }
            i = e.next;
        }
        None
    }

    /// Position of `key`, and whether this call added it.
    #[inline]
    pub fn insert(&mut self, key: NodeKey) -> (u32, bool) {
        if let Some(i) = self.get(&key) {
            return (i, false);
        }
        let i = self.entries.len();
        if i >= self.heads.len() {
            self.rebuild_heads((i + 1) * 2);
        }
        if i == self.entries.capacity() {
            self.entries.reserve_exact((i / 4).max(1024));
        }
        let slot = Self::slot(self.heads.len() - 1, &key);
        let head = &mut self.heads[slot];
        self.entries.push(Entry { key, next: *head });
        *head = i as u32;
        (i as u32, true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_ignore_order_and_tell_lengths_apart() {
        assert_eq!(facet_key(&[3, 1, 2]), facet_key(&[2, 3, 1]));
        assert_eq!(facet_key(&[4, 3, 1, 2]), facet_key(&[1, 2, 3, 4]));
        assert_eq!(facet_key(&[9, 2, 7, 5]), [2, 5, 7, 9]);
        assert_ne!(facet_key(&[1, 2, 3]), facet_key(&[1, 2, 3, 3]));
        assert_eq!(facet_key(&[5, 1]), facet_key_u32(&[1, 5]));
    }

    #[test]
    fn positions_follow_first_insertion_through_growth() {
        let mut t = NodeKeyTable::default();
        assert_eq!(t.get(&[1, 2, 3, PAD]), None);
        for round in 0..2 {
            for i in 0..5000u32 {
                // One hub node, as in a fan.
                assert_eq!(t.insert([1, i + 2, i + 3, PAD]), (i, round == 0));
            }
        }
        assert_eq!(t.len(), 5000);
        assert_eq!(t.get(&[1, 4001, 4002, PAD]), Some(3999));
    }
}
