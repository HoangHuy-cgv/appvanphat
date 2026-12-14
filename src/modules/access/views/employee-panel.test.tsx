import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { EmployeeWithLockout } from "../model/employee.ts";
import { EmployeePanel } from "./EmployeePanel.tsx";
import { EMPLOYEE_LABEL } from "./labels.ts";

const EMPLOYEE: EmployeeWithLockout = {
  id: "target",
  code: "NV-00010",
  name: "Tho viec",
  fullName: null,
  phone: "0901000010",
  role: "sales",
  status: "active",
  isLocked: false,
};

function render(canResetPassword: boolean): string {
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <EmployeePanel
          employees={[EMPLOYEE]}
          total={1}
          wrapRef={{ current: null }}
          padY={0}
          pagination={null}
          onSelect={() => {}}
          canUnlock={false}
          canResetPassword={canResetPassword}
        />
      ),
    },
  ]);
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe("EmployeePanel password reset action", () => {
  it("shows the reset button for the director surface", () => {
    const html = render(true);
    expect(html).toContain('data-testid="reset-employee-password"');
    expect(html).toContain(EMPLOYEE_LABEL.reset_password);
  });

  it("hides the reset button without the director action", () => {
    const html = render(false);
    expect(html).not.toContain('data-testid="reset-employee-password"');
    expect(html).not.toContain(EMPLOYEE_LABEL.reset_password);
  });
});
