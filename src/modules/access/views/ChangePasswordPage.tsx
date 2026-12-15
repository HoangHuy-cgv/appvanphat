import {
  Form,
  redirect,
  useActionData,
  type ActionFunctionArgs,
} from "react-router";

import { apiFetch, tryReadJson } from "../../platform/public.ts";

import { LABEL } from "./labels.ts";
import { clearMeCache } from "./me-cache.ts";

type ChangePasswordActionData = {
  error:
    "password_mismatch" | "current_password_wrong" | "change_password_failed";
};

export async function changePasswordAction({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  clearMeCache();
  const currentPassword = String(form.get("currentPassword") ?? "");
  const newPassword = String(form.get("newPassword") ?? "");
  const confirmPassword = String(form.get("confirmPassword") ?? "");
  if (newPassword !== confirmPassword) {
    return { error: "password_mismatch" } satisfies ChangePasswordActionData;
  }
  const response = await apiFetch("/api/auth/change-password", {
    method: "POST",
    json: { currentPassword, newPassword, revokeOtherSessions: true },
  });
  if (response.status === 401) return redirect("/sign-in");
  if (response.ok) return redirect("/");
  if (response.status === 400) {
    const payload = await tryReadJson<{ code?: string }>(response);
    if (payload?.code === "INVALID_PASSWORD") {
      return {
        error: "current_password_wrong",
      } satisfies ChangePasswordActionData;
    }
  }
  return { error: "change_password_failed" } satisfies ChangePasswordActionData;
}

export default function ChangePasswordPage() {
  const actionData = useActionData<typeof changePasswordAction>();
  return (
    <main className="sign-in">
      <Form className="sign-in__card" method="post">
        <h1 className="page__title">{LABEL.change_password}</h1>
        <p className="page__role">{LABEL.must_change_password}</p>
        <div className="field">
          <input
            className="field__input"
            id="currentPassword"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            placeholder={LABEL.current_password}
            aria-label={LABEL.current_password}
            required
          />
        </div>
        <div className="field">
          <input
            className="field__input"
            id="newPassword"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            placeholder={LABEL.new_password}
            aria-label={LABEL.new_password}
            required
          />
        </div>
        <div className="field">
          <input
            className="field__input"
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder={LABEL.confirm_password}
            aria-label={LABEL.confirm_password}
            required
          />
        </div>
        {actionData?.error ? (
          <span className="sign-in__error" role="alert">
            {LABEL[actionData.error]}
          </span>
        ) : null}
        <button className="button button--primary" type="submit">
          {LABEL.change_password}
        </button>
      </Form>
    </main>
  );
}
