const TYPST_SPECIAL_CHARS = /[\\#*_`$@<>[\]~^=/\-+]/g;

/** Escape Typst markup syntax characters in arbitrary user text. */
export function escapeTypst(value: string): string {
  return value.replace(TYPST_SPECIAL_CHARS, (ch) => `\\${ch}`);
}
