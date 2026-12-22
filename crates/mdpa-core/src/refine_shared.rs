//! Bookkeeping shared by the uniform and the selective refinement kernels.

use crate::fxhash::{FxHashMap, NodeIndex};
use crate::node_key::{facet_key, NodeKeyTable};

/// Set of undirected edges by node id.
#[derive(Default)]
pub struct EdgeSet(NodeKeyTable);

impl EdgeSet {
    #[inline]
    pub fn insert(&mut self, a: i32, b: i32) -> bool {
        self.0.insert(facet_key(&[a, b])).1
    }

    #[inline]
    pub fn contains(&self, a: i32, b: i32) -> bool {
        self.0.get(&facet_key(&[a, b])).is_some()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// One new node per distinct set of parent nodes, whichever cell asks first.
/// Each parent count has its own table, so sets of different sizes never meet.
#[derive(Default)]
pub struct SharedNodes {
    facets: [(NodeKeyTable, Vec<i32>); 3],
    other: FxHashMap<Vec<i32>, i32>,
}

impl SharedNodes {
    /// The node of `parents`; `next` is recorded and returned (with `true`) for a new set.
    #[inline]
    pub fn get_or(&mut self, parents: &[i32], next: i32) -> (i32, bool) {
        let n = parents.len();
        if (2..=4).contains(&n) {
            let (table, ids) = &mut self.facets[n - 2];
            let (at, added) = table.insert(facet_key(parents));
            if added {
                ids.push(next);
            }
            return (ids[at as usize], added);
        }
        let mut sorted = parents.to_vec();
        sorted.sort_unstable();
        match self.other.get(&sorted) {
            Some(&id) => (id, false),
            None => {
                self.other.insert(sorted, next);
                (next, true)
            }
        }
    }
}

/// Parent entity id -> ids of the entities that replaced it, for one entity kind.
#[derive(Default)]
pub struct Children {
    parents: Vec<i32>,
    ranges: Vec<(u32, u32)>,
    data: Vec<i32>,
    index: Option<NodeIndex>,
}

impl Children {
    #[inline]
    pub fn add(&mut self, parent: i32, kids: &[i32]) {
        self.parents.push(parent);
        self.ranges.push((self.data.len() as u32, kids.len() as u32));
        self.data.extend_from_slice(kids);
    }

    /// Build the lookup once every parent is known; a repeated parent keeps its last entry.
    pub fn seal(&mut self) {
        self.index = Some(NodeIndex::new(&self.parents));
    }

    #[inline]
    pub fn get(&self, id: i32) -> Option<&[i32]> {
        let (start, len) = self.ranges[self.index.as_ref().expect("sealed").at(id)?];
        Some(&self.data[start as usize..(start + len) as usize])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nodes_are_shared_per_parent_set() {
        let mut s = SharedNodes::default();
        assert_eq!(s.get_or(&[1, 2], 10), (10, true));
        assert_eq!(s.get_or(&[2, 1], 11), (10, false));
        assert_eq!(s.get_or(&[4, 3, 2, 1], 11), (11, true));
        assert_eq!(s.get_or(&[1, 2, 3, 4], 12), (11, false));
        assert_eq!(s.get_or(&[8, 7, 6, 5, 4, 3, 2, 1], 12), (12, true));
        assert_eq!(s.get_or(&[1, 2, 3, 4, 5, 6, 7, 8], 13), (12, false));
    }

    #[test]
    fn children_keep_the_last_entry_of_a_repeated_parent() {
        let mut c = Children::default();
        c.add(5, &[5, 20]);
        c.add(7, &[7]);
        c.add(5, &[5, 21, 22]);
        c.seal();
        assert_eq!(c.get(5), Some(&[5, 21, 22][..]));
        assert_eq!(c.get(7), Some(&[7][..]));
        assert_eq!(c.get(6), None);
    }
}
