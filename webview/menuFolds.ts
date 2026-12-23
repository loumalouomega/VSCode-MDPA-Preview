/**
 * Folding groups inside a dropdown menu: `<details class="tb-fold" data-fold="id">`
 * with the group's name as its `<summary>`. The browser does the folding; this
 * only remembers which groups were left open, on this machine, for every
 * document. The markup's own `open` attribute is the starting point.
 */
export function rememberFolds(panel: HTMLElement | null, key: string): void {
  if (!panel) return;
  const folds = Array.from(panel.querySelectorAll<HTMLDetailsElement>(".tb-fold[data-fold]"));
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved && typeof saved === "object") {
      for (const fold of folds) {
        const open = (saved as Record<string, unknown>)[fold.dataset.fold!];
        if (typeof open === "boolean") fold.open = open;
      }
    }
  } catch { /* storage unavailable or damaged: keep the starting point */ }
  for (const fold of folds) {
    fold.addEventListener("toggle", () => {
      try {
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(folds.map((f) => [f.dataset.fold!, f.open]))));
      } catch { /* sandboxed webview */ }
    });
  }
}

/** False for anything inside a folded group; the group's own name stays reachable. */
export function isUnfolded(el: HTMLElement): boolean {
  const shut = el.closest(":is(details):not([open])");
  if (!shut) return true;
  return el.parentElement === shut && el.tagName === "SUMMARY" && !shut.parentElement?.closest(":is(details):not([open])");
}
