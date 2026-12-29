/** The python executable to use when the setting is left at its default. */
export function defaultPythonPath(platform: string): string {
  return platform === "win32" ? "python" : "python3";
}
