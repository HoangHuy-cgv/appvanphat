import { InputError } from "./input-error.ts";

export function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new InputError(
      "invalid_text",
      `expected text, not ${Array.isArray(value) ? "an array" : typeof value}`,
    );
  }
  return value.trim() !== "" ? value.trim() : null;
}
