import { Form } from "react-router";

import {
  ASSIGNABLE_ROLES,
  EMPLOYEE_LABEL,
  EmployeeViewDrawer,
  isFactoryRole,
  ROLE_LABEL,
  type EmployeeWithLockout,
} from "../../../access/public.ts";
import { InlineField } from "../../../platform/public.ts";

export function EmployeeCreateForm({ onCancel }: { onCancel: () => void }) {
  return (
    <Form
      method="post"
      className="partner-drawer-form"
      data-testid="create-employee"
    >
      <input type="hidden" name="intent" value="create_employee" />
      <div className="drawer-form__body">
        <div className="inline-form">
          <label className="inline-row" htmlFor="create-employee-name">
            <span className="inline-row__label">
              {EMPLOYEE_LABEL.employee_name}
            </span>
            <InlineField>
              <input
                className="inline-field__input"
                id="create-employee-name"
                name="name"
                aria-label={EMPLOYEE_LABEL.employee_name}
                placeholder={`${EMPLOYEE_LABEL.employee_name}...`}
                required
                maxLength={200}
                data-testid="create-employee-name"
              />
            </InlineField>
          </label>
          <label className="inline-row" htmlFor="create-employee-full-name">
            <span className="inline-row__label">
              {EMPLOYEE_LABEL.employee_full_name}
            </span>
            <InlineField>
              <input
                className="inline-field__input"
                id="create-employee-full-name"
                name="fullName"
                aria-label={EMPLOYEE_LABEL.employee_full_name}
                placeholder={`${EMPLOYEE_LABEL.employee_full_name}...`}
                maxLength={200}
                data-testid="create-employee-full-name"
              />
            </InlineField>
          </label>
          <label className="inline-row" htmlFor="create-employee-phone">
            <span className="inline-row__label">
              {EMPLOYEE_LABEL.phone_number}
            </span>
            <InlineField>
              <input
                className="inline-field__input"
                id="create-employee-phone"
                name="phone"
                aria-label={EMPLOYEE_LABEL.phone_number}
                placeholder={`${EMPLOYEE_LABEL.phone_number}...`}
                required
                data-testid="create-employee-phone"
              />
            </InlineField>
          </label>
          <label className="inline-row" htmlFor="create-employee-role">
            <span className="inline-row__label">{EMPLOYEE_LABEL.role}</span>
            <InlineField>
              <select
                className="inline-field__select"
                id="create-employee-role"
                name="role"
                aria-label={EMPLOYEE_LABEL.role}
                defaultValue="sales"
                data-testid="create-employee-role"
              >
                {ASSIGNABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>
        </div>
      </div>
      <div className="drawer-footer">
        <button
          type="button"
          className="button button--ghost"
          onClick={onCancel}
        >
          {EMPLOYEE_LABEL.cancel}
        </button>
        <button
          type="submit"
          className="button button--primary"
          data-testid="create-employee-submit"
        >
          {EMPLOYEE_LABEL.save}
        </button>
      </div>
    </Form>
  );
}

export function EmployeeRoleForm({
  employee,
  onCancel,
}: {
  employee: EmployeeWithLockout;
  onCancel: () => void;
}) {
  const factory = isFactoryRole(employee.role);
  return (
    <Form
      method="post"
      className="partner-drawer-form"
      data-testid="edit-employee"
    >
      <input type="hidden" name="intent" value="update_employee_role" />
      <input type="hidden" name="id" value={employee.id} />
      <div className="drawer-form__body">
        <div className="inline-form">
          <label className="inline-row" htmlFor="edit-employee-role">
            <span className="inline-row__label">{EMPLOYEE_LABEL.new_role}</span>
            <InlineField>
              <select
                className="inline-field__select"
                id="edit-employee-role"
                name="role"
                aria-label={EMPLOYEE_LABEL.new_role}
                defaultValue={employee.role}
                data-testid="edit-employee-role"
              >
                {factory ? (
                  <option value={employee.role} disabled>
                    {ROLE_LABEL[employee.role]}
                  </option>
                ) : null}
                {ASSIGNABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
              </select>
            </InlineField>
          </label>
        </div>
      </div>
      <div className="drawer-footer">
        <button
          type="button"
          className="button button--ghost"
          onClick={onCancel}
        >
          {EMPLOYEE_LABEL.cancel}
        </button>
        <button
          type="submit"
          className="button button--primary"
          data-testid="save-employee"
        >
          {EMPLOYEE_LABEL.save}
        </button>
      </div>
    </Form>
  );
}

export function EmployeeManageDrawer({
  employee,
  canEdit,
  canResetPassword,
  onEdit,
}: {
  employee: EmployeeWithLockout;
  canEdit: boolean;
  canResetPassword: boolean;
  onEdit: () => void;
}) {
  const active = employee.status === "active";
  return (
    <div className="drawer-view">
      <EmployeeViewDrawer employee={employee} />
      {canEdit && active ? (
        <div className="drawer-footer drawer-footer--between">
          <div>
            <Form method="post" data-testid="deactivate-employee-form">
              <input type="hidden" name="intent" value="deactivate_employee" />
              <input type="hidden" name="id" value={employee.id} />
              <button
                className="button button--danger"
                type="submit"
                aria-label={EMPLOYEE_LABEL.deactivate_employee}
                title={EMPLOYEE_LABEL.deactivate_employee}
                data-testid="deactivate-employee"
              >
                {EMPLOYEE_LABEL.deactivate_employee}
              </button>
            </Form>
            {canResetPassword ? (
              <Form
                method="post"
                data-testid="reset-password-form"
                style={{ display: "inline", marginInlineStart: "0.5rem" }}
              >
                <input type="hidden" name="intent" value="reset_password" />
                <input type="hidden" name="id" value={employee.id} />
                <button
                  className="button button--secondary"
                  type="submit"
                  aria-label={EMPLOYEE_LABEL.reset_password}
                  title={EMPLOYEE_LABEL.reset_password}
                  data-testid="reset-employee-password-detail"
                >
                  {EMPLOYEE_LABEL.reset_password}
                </button>
              </Form>
            ) : null}
          </div>
          <div className="drawer-footer__actions">
            <button
              type="button"
              className="button button--primary"
              onClick={onEdit}
            >
              {EMPLOYEE_LABEL.change_role}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
