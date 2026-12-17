# Sign in

Employees enter the app with their phone number and password. The form reports failed attempts and sends first-time users to the password change screen.

## Sub-features

- `sign-in-entry` opens the signed-out form.
- `sign-in-bad-password` shows a refusal without opening the shell.
- `sign-in-lockout` reports repeated failures.
- `sign-in-success` opens the next screen appropriate to the account.

## How to get to it (user POV)

Open `/sign-in`, or open a protected URL in a signed-out browser. Use an app-enabled employee.

## Driving it with the local browser harness

Use the disposable fixture employee and a fresh signed-out browser.

1. Run the existing Playwright workflow. Submit through the real form and assert the visible lockout after repeated failures. Run the [first sign-in recipe](change-password.md) for the successful path.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e sign-in-lockout.spec.ts --project=chromium --retries=0
   ```

2. **Proof.** Retain the Playwright transcript with route and state assertions. For investigation, append `--trace on` and retain the corresponding trace.

## Gotchas

The developer session shortcut bypasses this form. Use the real form to prove sign-in.
