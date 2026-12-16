export class InputError extends Error {
  readonly code: string;
  readonly status = 400;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InputError";
    this.code = code;
  }
}

export function optionalText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new InputError(
      "invalid_text",
      `expected text, not ${Array.isArray(value) ? "an array" : typeof value}`,
    );
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
