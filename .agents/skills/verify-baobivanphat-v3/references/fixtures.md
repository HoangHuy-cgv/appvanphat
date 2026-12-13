# Fixtures

Employees, credentials, and route aliases. Read this when a phone, a password, or a route matters;
the procedure is in [../SKILL.md](../SKILL.md). Seed contents and preconditions are in the body of
that file — this page does not repeat them.

| Phone        | Role code          | Vietnamese label |
| :----------- | :----------------- | :--------------- |
| `0901000001` | `warehouse`        | Thủ kho          |
| `0901000002` | `accountant`       | Kế toán          |
| `0901000003` | `director`         | Giám đốc         |
| `0901000004` | `sales`            | Kinh doanh       |
| `0901000005` | `workshop_manager` | Quản lý xưởng    |

Temporary password `VanPhat!2026` until changed.

`control-v3` takes any route path (a bare name gains its leading `/`; there is
no alias table). Known routes: `/`, `/sign-in`, `/change-password`, `/catalog`,
`/quotations`, `/sales`, `/purchase`, `/production`, `/inventory`, `/delivery`,
`/blowing-inventory`, `/money`, `/blowing`, `/blowing-documents`.

A route resolving is not evidence that a shipped flow works.

`control-v3` signs in through `POST /api/dev/session`, so its report says `auth: dev-session`.
That is a bypass, not a sign-in. Prove sign-in, lockout, and role authorization through `/sign-in`
with the form, as the auth specs do.
