import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EMPLOYEE_LABEL } from "../../access/public.ts";
import { ActionStrip } from "./ActionStrip.tsx";

describe("ActionStrip password reset result", () => {
  it("shows the one-time temp password with a copy button and the first-sign-in note", () => {
    const html = renderToStaticMarkup(
      <ActionStrip
        actionData={{
          status: 200,
          code: "NV-00010",
          tempPassword: "K7mQ9xR2pT4w",
          passwordReset: true,
          history: [],
        }}
      />,
    );
    expect(html).toContain(EMPLOYEE_LABEL.password_reset_done);
    expect(html).toContain("K7mQ9xR2pT4w");
    expect(html).toContain('data-testid="copy-temp-password"');
    expect(html).toContain(EMPLOYEE_LABEL.copy_password);
    expect(html).toContain(EMPLOYEE_LABEL.password_reset_first_sign_in);
    expect(html).toContain('data-testid="password-reset-result"');
  });

  it("does not show the reset note for a hire temp password", () => {
    const html = renderToStaticMarkup(
      <ActionStrip
        actionData={{ status: 201, tempPassword: "K7mQ9xR2pT4w" }}
      />,
    );
    expect(html).toContain("K7mQ9xR2pT4w");
    expect(html).not.toContain(EMPLOYEE_LABEL.password_reset_first_sign_in);
    expect(html).not.toContain('data-testid="copy-temp-password"');
  });
});
