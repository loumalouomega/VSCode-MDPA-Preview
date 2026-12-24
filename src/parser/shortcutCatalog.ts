/**
 * The viewer's keyboard shortcuts, for embedders that list them (mesh item 73).
 * Pure (no vscode / DOM). The standard-view table is the one the key handler
 * reads, so those rows cannot drift from what the keys do.
 */

export interface MeshShortcut {
  /** As shown to the user, e.g. "1" or "Esc". */
  key: string;
  label: string;
}

/** Standard views: key -> [viewing direction, name]. */
export const STANDARD_VIEWS: Record<string, [[number, number, number], string]> = {
  "1": [[1, 0, 0], "View from +X (right)"],
  "2": [[-1, 0, 0], "View from -X (left)"],
  "3": [[0, 1, 0], "View from +Y (top)"],
  "4": [[0, -1, 0], "View from -Y (bottom)"],
  "5": [[0, 0, 1], "View from +Z (front)"],
  "6": [[0, 0, -1], "View from -Z (back)"],
  i: [[1, 1, 1], "Isometric view"],
};

export function meshShortcutCatalog(): MeshShortcut[] {
  return [
    ...Object.entries(STANDARD_VIEWS).map(([key, [, label]]) => ({ key, label })),
    { key: "/", label: "Focus the command line" },
    { key: "Down or -", label: "Pick the next entity behind" },
    { key: "Up or +", label: "Pick the previous entity in front" },
    { key: "Enter", label: "Finish a lasso selection" },
    { key: "Esc", label: "Cancel the current selection or follow mode" },
  ];
}
