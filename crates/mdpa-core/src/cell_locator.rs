//! Point location over the blocks TypeScript describes as JSON. The locator
//! itself is shared through KKSS-Common.

pub(crate) use kkss_common::cells::cell_locator::*;

pub(crate) fn parse_block_metas(blocks: Option<&serde_json::Value>) -> (Vec<BlockMeta>, usize, usize) {
    let mut block_metas = Vec::new();
    let mut tet_cap = 0usize;
    let mut tri_cap = 0usize;
    if let Some(arr) = blocks.and_then(|b| b.as_array()) {
        for b in arr {
            let vtk = if b["vtkCellType"].is_null() {
                None
            } else {
                b["vtkCellType"].as_i64().map(|v| v as i32)
            };
            let count = b["count"].as_u64().unwrap_or(0) as usize;
            let stride = b["stride"].as_u64().unwrap_or(0) as usize;
            if let Some((tets, tris)) = simplices_per_cell(vtk) {
                tet_cap = tet_cap.saturating_add(count.saturating_mul(tets));
                tri_cap = tri_cap.saturating_add(count.saturating_mul(tris));
            }
            block_metas.push(BlockMeta { vtk, count, stride });
        }
    }
    (block_metas, tet_cap, tri_cap)
}
