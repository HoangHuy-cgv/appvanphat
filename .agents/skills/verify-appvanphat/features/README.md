# Appvanphat feature map

## Baseline preconditions

- Use the worktree and local browser setup in the [verification skill](../SKILL.md). Run Doctor before the first drive and after an unexpected failure.
- Use disposable local data. The snapshot helper signs in as the seeded director by default. Use the fixture-backed browser tests for other roles, populated flows and real authentication.
- Use desktop for editing and a `390x844` viewport for the mobile navigation flows. Follow the entry's role and fixture prerequisites.

## Driving conventions

- Run commands from the worktree root. Prefer user-visible menu links and semantic locators, then stable test IDs. Wait for the selected control, visible data, or route to settle.
- A direct route proves the destination. If navigation itself is in scope, use the menu too. Reopen saved records to check persistence.
- Each isolated snapshot starts a clean server and browser. Rerunning it does not carry changes forward. Use a fixture-backed test for a multi-step mutation. Run tests serially in a worktree because the ordinary runner resets that worktree's disposable test state.

## Proof and skip reporting

- Record the feature ID, checkout, role, fixture, action, outcome, and evidence path. For posted documents, include the state and any balance or quantity change with units.
- Use screenshots and ARIA together for screen state, or the fixture assertions for persistence and refusal. If a command allows empty data, inspect the selected state and report whether rows were present. A heading alone is insufficient.
- Report skipped variants with the route, applicable prerequisite and reason. If a role is refused, assert the actual refusal and retain the evidence. A planned recipe does not count as a live pass.
- Route inventory below covers the installed user-facing router. API endpoints and development tools are outside that inventory. Unmatched paths and failed navigations use a shared router error view without a registered screen route.

## Feature entry contract

Start with a user-facing summary. List the stable sub-feature IDs and expected behavior, followed by user entry paths and roles, runnable local commands and proof, then gotchas. Include success and affected empty, error, cancel and persistence paths. Keep feature entries free of implementation source links.

## Features

For a full sweep, follow this table top to bottom. The two live proof points used when introducing the map were the catalog print-tool tab and the production payment gate. Other entries are recipes to run when their surfaces are in scope.

| Registered route     | Feature file                                       |
| -------------------- | -------------------------------------------------- |
| `/sign-in`           | [Sign in](sign-in.md)                              |
| `/change-password`   | [Change password](change-password.md)              |
| `/`                  | [Home and navigation](home.md)                     |
| `/overview`          | [Mobile overview](overview.md)                     |
| `/more`              | [Mobile screen directory](more.md)                 |
| `/catalog`           | [Catalog](catalog.md)                              |
| `/quotations`        | [Quotations](quotations.md)                        |
| `/sales`             | [Sales orders](sales.md)                           |
| `/purchase`          | [Purchasing](purchase.md)                          |
| `/production`        | [Production board](production.md)                  |
| `/delivery`          | [Delivery](delivery.md)                            |
| `/inventory`         | [Inventory](inventory.md)                          |
| `/money`             | [Finance](money.md)                                |
| `/money/approve`     | [Mobile expense approval](approve.md)              |
| `/blowing`           | [Blowing workshop cashbook](blowing-cashbook.md)   |
| `/blowing-documents` | [Blowing workshop documents](blowing-documents.md) |
| `/blowing-inventory` | [Blowing workshop inventory](blowing-inventory.md) |
