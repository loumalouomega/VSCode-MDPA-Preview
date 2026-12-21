/** Search and customize the real command groups. Only the presentation order,
 * group visibility and favorites are stored, never document data or handlers. */
export function ribbonTools<T extends { label: string; title: string }>(
  viewer: string,
  tabs: { name: string; groups: { name: string; items: T[] }[] }[],
  id: (item: T) => string,
  run: (item: T) => void,
  disabled: (item: T) => boolean,
  redraw: () => void,
) {
  const key = "viewer.ribbon." + viewer;
  function readList(name: string): string[] {
    try {
      const value = JSON.parse(localStorage.getItem(key + name) || "[]");
      if (Array.isArray(value)) return value.filter(v => typeof v === "string");
    } catch { /* Storage is optional in extension webviews. */ }
    return [];
  }
  const favorites = new Set(readList(".favorites"));
  const hidden = new Set(readList(".hidden"));
  const groupKey = (tab: string, group: string) => tab + "/" + group;
  const original = tabs.flatMap(tab => tab.groups.map(group => groupKey(tab.name, group.name)));
  const saved = readList(".order");
  const order = Array.from(new Set([...saved.filter(k => original.includes(k)), ...original]));
  function save() {
    try {
      localStorage.setItem(key + ".favorites", JSON.stringify([...favorites]));
      localStorage.setItem(key + ".hidden", JSON.stringify([...hidden]));
      localStorage.setItem(key + ".order", JSON.stringify(order));
    } catch { /* Changes still apply for this session. */ }
  }
  function show() {
    const dialog = document.createElement("dialog");
    dialog.className = "ribbon-settings";
    dialog.setAttribute("aria-label", "Find commands and customize ribbon");
    const header = document.createElement("div");
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Find a command…";
    search.setAttribute("aria-label", "Find a command");
    const list = document.createElement("div");
    list.className = "ribbon-results";
    // Let the dialog handle keyboard input, including Escape.
    dialog.addEventListener("keydown", e => e.stopPropagation());
    const addButton = (row: HTMLElement, label: string, title: string, action: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.onclick = action;
      row.append(b);
      return b;
    };
    header.append(search);
    let groups = false;
    const mode = addButton(header, "Customize", "Toggle ribbon customization", () => {
      groups = !groups;
      search.placeholder = groups ? "Find a group…" : "Find a command…";
      mode.textContent = groups ? "Commands" : "Customize";
      search.value = "";
      render();
      search.focus();
    });
    addButton(header, "×", "Close", () => dialog.close());
    dialog.append(header, list);
    function render() {
      list.replaceChildren();
      const query = search.value.trim().toLowerCase();
      for (const tab of tabs) {
        const keys = order.filter(k => k.startsWith(tab.name + "/"));
        for (const [pos, k] of keys.entries()) {
          const group = tab.groups.find(g => groupKey(tab.name,g.name) === k)!;
          if (groups) {
            if (!k.toLowerCase().includes(query)) continue;
            const row = document.createElement("div");
            list.append(row);
            const toggle = addButton(row, (hidden.has(k) ? "○ " : "✓ ") + k, "Show or hide " + k, () => {
              if (hidden.has(k)) hidden.delete(k); else hidden.add(k);
              save(); redraw(); render();
            });
            toggle.setAttribute("aria-pressed", String(!hidden.has(k)));
            for (const step of [-1, 1]) {
              const next = keys[pos + step];
              const move = addButton(row, step < 0 ? "↑" : "↓", (step < 0 ? "Move up " : "Move down ") + k, () => {
                const a = order.indexOf(k), b = order.indexOf(next);
                [order[a],order[b]] = [next,k];
                save(); redraw(); render();
              });
              move.disabled = !next;
            }
            continue;
          }
          for (const item of group.items) {
            if (!(k + " " + item.label + " " + item.title).toLowerCase().includes(query)) continue;
            const row = document.createElement("div");
            const fav = favorites.has(id(item));
            row.style.order = fav ? "-1" : "0";
            const command = addButton(row, item.label, item.title, () => { dialog.close(); run(item); });
            command.disabled = disabled(item);
            const hint = document.createElement("small");
            hint.textContent = k;
            row.append(hint);
            const star = addButton(row, fav ? "★" : "☆", "Favorite " + item.label, () => {
              if (fav) favorites.delete(id(item)); else favorites.add(id(item));
              save(); render();
            });
            star.setAttribute("aria-pressed", String(fav));
            list.append(row);
          }
        }
      }
      if (!list.childElementCount) list.textContent = "No matches";
    }
    search.oninput = render;
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    render();
    dialog.showModal();
    search.focus();
  }
  document.addEventListener("find-ribbon-command", show);
  return function arrange<G>(tab: string, groups: readonly G[], name: (group: G) => string): G[] {
    const keyOf = (g: G) => groupKey(tab, name(g));
    return groups.filter(g => !hidden.has(keyOf(g))).sort((a,b) => order.indexOf(keyOf(a)) - order.indexOf(keyOf(b)));
  };
}
