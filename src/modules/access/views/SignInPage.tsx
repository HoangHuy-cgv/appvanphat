import {
  Form,
  redirect,
  useActionData,
  type ActionFunctionArgs,
} from "react-router";

import {
  apiFetch,
  preloadDefaultScreen,
  tryReadJson,
} from "../../platform/public.ts";

import { LABEL } from "./labels.ts";
import { clearMeCache } from "./me-cache.ts";

type SignInActionData = {
  error:
    | "wrong_credentials"
    | "account_locked"
    | "inactive_employee"
    | "no_permission";
};

export function signInLoader() {
  preloadDefaultScreen();
  return null;
}

export async function signInAction({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  clearMeCache();
  preloadDefaultScreen();
  const response = await apiFetch("/api/auth/sign-in/phone-number", {
    method: "POST",
    json: {
      phoneNumber: String(form.get("phoneNumber") ?? ""),
      password: String(form.get("password") ?? ""),
    },
  });
  if (response.ok) return redirect("/");
  const result = await tryReadJson<{ error?: string }>(response);
  const error = result?.error;
  if (error === "account_locked") return { error } satisfies SignInActionData;
  if (error === "inactive_employee")
    return { error } satisfies SignInActionData;
  if (error === "no_permission") return { error } satisfies SignInActionData;
  return { error: "wrong_credentials" } satisfies SignInActionData;
}

export default function SignInPage() {
  const actionData = useActionData<typeof signInAction>();
  return (
    <main className="sign-in">
      <Form className="sign-in__card" method="post">
        <h1 className="sign-in__title">{LABEL.sign_in}</h1>
        <div className="sign-in__brand">
          <img
            className="sign-in__mark"
            src="/brand/logo-vanphat-mark.svg"
            alt=""
            aria-hidden
          />
          <span className="sign-in__wordmark">BAO BÌ VẠN PHÁT</span>
        </div>
        <div className="field">
          <input
            className="field__input"
            id="phoneNumber"
            autoFocus
            name="phoneNumber"
            type="tel"
            autoComplete="username"
            inputMode="numeric"
            placeholder={LABEL.phone_number}
            aria-label={LABEL.phone_number}
            required
          />
        </div>
        <div className="field">
          <input
            className="field__input"
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder={LABEL.password}
            aria-label={LABEL.password}
            required
          />
        </div>
        {actionData?.error ? (
          <span className="sign-in__error" role="alert">
            {LABEL[actionData.error]}
          </span>
        ) : null}
        <button className="button button--primary" type="submit">
          {LABEL.sign_in}
        </button>
      </Form>
    </main>
  );
}
