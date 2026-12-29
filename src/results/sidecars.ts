import * as path from "node:path";
import { meshStem } from "../parser/meshFormats";
function sidecarBase(meshFsPath: string): string {
  const resolved = path.resolve(meshFsPath);
  return path.join(path.dirname(resolved), meshStem(resolved));
}
export function viewFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosview.json`;
}
export function runFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosrun.json`;
}
export function ruleFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosrules.json`;
}
