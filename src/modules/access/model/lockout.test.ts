import { describe, expect, it } from "vitest";

import { isLocked, LOCKOUT_THRESHOLD, type Outcome } from "./lockout.ts";

const wrong: Outcome = "wrong_password";

describe("isLocked", () => {
  it("leaves four wrong passwords unlocked", () => {
    expect(isLocked([wrong, wrong, wrong, wrong])).toBe(false);
  });

  it("locks at five wrong passwords in a row", () => {
    expect(LOCKOUT_THRESHOLD).toBe(5);
    expect(isLocked([wrong, wrong, wrong, wrong, wrong])).toBe(true);
  });

  it("counts only the run after the newest success", () => {
    expect(isLocked([wrong, wrong, wrong, wrong, "success"])).toBe(false);
  });

  it("stays locked after a refusal row is written", () => {
    expect(
      isLocked(["account_locked", wrong, wrong, wrong, wrong, wrong]),
    ).toBe(true);
  });

  it("leaves the account open after an unlock row on top of five wrong passwords", () => {
    expect(isLocked(["unlock", wrong, wrong, wrong, wrong, wrong])).toBe(false);
    expect(
      isLocked(["success", "unlock", wrong, wrong, wrong, wrong, wrong]),
    ).toBe(false);
  });
});
