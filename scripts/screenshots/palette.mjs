/**
 * Types a command into the open palette until VS Code offers it.
 *
 * The palette does not refresh its rows when an extension registers late, so a
 * command typed right after start-up can stay "No matching commands" for good.
 */
export async function offerCommand(input, rows, text) {
  for (let attempt = 0; attempt < 12; attempt++) {
    await input.fill(`>${text}`);
    const row = rows.filter({ hasText: text }).first();
    if (await row.waitFor({ state: "visible", timeout: 2500 }).then(() => true, () => false)) return;
    await input.fill(">");
  }
  throw new Error(`VS Code never offered "${text}"`);
}
