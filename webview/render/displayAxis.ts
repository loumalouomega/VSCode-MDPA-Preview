import { type UpAxis } from "../../src/parser/render/upAxis";

// One webview per document, initialized by embedders before loading geometry.
export let displayAxis: UpAxis = "y";
export function setDisplayAxis(value: UpAxis): void {
  displayAxis = value;
}
