import { labelFor } from "../../../labels/index.ts";

export { ROLE_LABEL, SCREEN_LABEL } from "../model/roles.ts";

export const LABEL = {
  sign_in: labelFor("action", "sign_in"),
  sign_out: labelFor("action", "sign_out"),
  phone_number: labelFor("field", "phone_number"),
  password: labelFor("field", "password"),
  wrong_credentials: labelFor("refusal", "wrong_credentials"),
  account_locked: labelFor("refusal", "account_locked"),
  inactive_employee: labelFor("refusal", "inactive_employee"),
  no_permission: labelFor("refusal", "no_permission"),
  change_password: labelFor("action", "change_password"),
  current_password: labelFor("field", "current_password"),
  new_password: labelFor("field", "new_password"),
  confirm_password: labelFor("field", "confirm_password"),
  must_change_password: labelFor("refusal", "must_change_password"),
  password_mismatch: labelFor("refusal", "password_mismatch"),
  current_password_wrong: labelFor("refusal", "current_password_wrong"),
  change_password_failed: labelFor("refusal", "change_password_failed"),
} as const;

export const TERM = {
  back_to_home: labelFor("action", "back_to_home"),
} as const;

export const EMPLOYEE_LABEL = {
  phone_number: labelFor("field", "phone_number"),
  employee: labelFor("entity", "employee"),
  role: labelFor("field", "role"),
  status: labelFor("field", "status"),
  action: labelFor("field", "action"),
  locked: labelFor("employee_status", "locked"),
  active: labelFor("employee_status", "active"),
  unlock: labelFor("action", "unlock"),
  unlock_locked_account: labelFor("action", "unlock_locked_account"),
  unlock_done: labelFor("refusal", "unlock_done"),
  unlock_not_locked: labelFor("refusal", "unlock_not_locked"),
  reset_password: labelFor("action", "reset_password"),
  copy_password: labelFor("action", "copy_password"),
  password_reset_done: labelFor("refusal", "password_reset_done"),
  password_reset_first_sign_in: labelFor(
    "refusal",
    "password_reset_first_sign_in",
  ),
  create_employee: labelFor("action", "create_employee"),
  temp_password: labelFor("field", "temp_password"),
  employee_name: labelFor("field", "employee_name"),
  employee_full_name: labelFor("field", "full_name"),
  change_role: labelFor("action", "change_role"),
  new_role: labelFor("field", "new_role"),
  deactivate_employee: labelFor("action", "deactivate_employee"),
  inactive: labelFor("employee_status", "inactive"),
  save: labelFor("action", "save"),
  cancel: labelFor("action", "cancel"),
} as const;
