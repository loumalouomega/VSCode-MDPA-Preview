/**
 * Numbers in the colour-range and threshold fields. A narrow field cuts off
 * the end of a long number, and with it the exponent: 3.5236e-9 read as 3.52.
 * The field shows a short form and remembers the exact value behind it.
 */
export function shortNumber(value: number): string {
  return Number.isFinite(value) ? String(Number(value.toPrecision(5))) : String(value);
}

/** The exact value while the text is still the one shown for it, otherwise what was typed. */
export function rangeValue(text: string, exact: number | undefined): number {
  return exact !== undefined && text === shortNumber(exact) ? exact : Number(text);
}
