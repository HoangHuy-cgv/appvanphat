# Change password

Employees with a temporary password replace it before they can use the protected screens.

## Sub-features

- `change-password-required` redirects a temporary-password session to the form.
- `change-password-invalid` keeps the form open on an incorrect current or rejected new password.
- `change-password-save` opens the authorized home screen after a valid change.

## How to get to it (user POV)

Sign in as an employee with a temporary password. The app opens `/change-password`.

## Driving it with the local browser harness

Use the disposable first-sign-in fixture with the temporary password still active.

1. Run the existing Playwright workflow. Assert the first sign-in redirect, both validation errors, and arrival at `/sales` after saving. The fixture restores the temporary password.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e first-sign-in.spec.ts --project=chromium --retries=0
   ```

2. **Proof.** Retain the Playwright transcript with route and state assertions. For investigation, append `--trace on` and retain the corresponding trace.

## Gotchas

A fresh dev session would miss the temporary-password gate. Capture status and headings without retaining password fields.
