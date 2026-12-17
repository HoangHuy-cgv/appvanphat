# Home and navigation

The signed-in shell presents the user’s granted destinations and routes the home entry to the appropriate screen.

## Sub-features

- `home-desktop` opens a granted default screen or displays the welcome panel when none is available.
- `home-mobile` opens `Tổng quan`.
- `home-signed-out` sends a protected visit to sign-in.
- `home-grants` hides unavailable screen links.

## How to get to it (user POV)

Visit `/` or finish signing in. Desktop uses the sidebar. Mobile uses the bottom navigation. Any signed-in app role can enter.

## Driving it with the local browser harness

Use the isolated director seed. A populated variant needs matching local fixture records.

1. Run the snapshot and confirm the expected UI state. The seeded desktop director lands on `/sales`.

   ```sh
   node scripts/control-v3.mjs snapshot / --isolated --expect-screen "Đơn hàng" --expect-no-text "Không có quyền" --allow-empty --out ".audit/feature-map/home"
   ```

2. **Proof.** Inspect the printed URL and PNG and ARIA JSON paths. Confirm the final pane or selected control in the ARIA tree and retain the evidence after cleanup.

3. For populated data and mutation or refusal assertions, run the fixture-backed scenario. Use the Playwright transcript and affected document state as evidence.

   ```sh
   ALLOW_LOCAL_E2E=1 pnpm test:e2e nav-labels.spec.ts --project=chromium --retries=0
   ```

Use the [overview](overview.md) and [sign-in](sign-in.md) recipes for mobile and signed-out entry.

## Gotchas

To check the desktop welcome fallback, use a disposable employee with zero screen grants. The default seed has grants, so its redirect leaves that fallback unexercised.
