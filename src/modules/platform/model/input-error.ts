import { isRecord } from "./record.ts";

export class InputError extends Error {
  readonly code: string;
  readonly status = 400;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InputError";
    this.code = code;
  }
}

export function isInputError(error: unknown): error is InputError {
  if (error instanceof InputError) return true;
  if (!isRecord(error)) return false;
  const candidate = error;
  return (
    candidate.name === "InputError" &&
    candidate.status === 400 &&
    typeof candidate.code === "string"
  );
}
