# Bao Bì Vạn Phát v3

Rebuild of the Vạn Phát packaging system: orders, buying, stock, production, delivery, money.
Vietnamese UI, English backend codes, one concept per word.

What ships is proved by targeted Playwright specs in `tests/e2e/`. Production deploy is configured. Remote `HoangHuy-cgv/baobivanphat-v3`, private.

## What this repo is

|                  |                                                                                                                |
| :--------------- | :------------------------------------------------------------------------------------------------------------- |
| Business         | Bao Bì Vạn Phát, flexible packaging: laminated pouches and rolls, single-film pouches, stocked laundry pouches |
| Devices          | desktop web for all five roles (`1920×1080` primary) plus a proved `390px` mobile path                         |
| Baseline studied | `frappe/erpnext` v16 + `frappe/frappe` v16, vocabulary and document shape only                                 |
| Policy           | Dune: one directory per feature, rules enforced by checks where a check exists; review holds judgment          |
| Accounting       | statutory books stay outside; the data is shaped so they can be produced later                                 |

## First read, in this order

1. `AGENTS.md` - how to work: commands, boundaries, and the merge loop. It owns the commands, boundaries, and merge loop; the list below is the order for a first read, not for every task.
   1b. `docs/tech/setup-and-organization.md` - repo organization, setup, and the 1→2→3 verification order. It owns structure/proof; business rules stay in `docs/business/`.
2. `docs/business/glossary.md` - one code, one label, for every concept.
3. `docs/business/flow.md` - the sales order is the root; everything hangs off it.
4. `tests/e2e/` - what ships, with one spec per flow (the single source of truth for UI journeys).

Every other document is reached from the owner table in `docs/business/README.md` and the Pointers section of `AGENTS.md`.

## What is still open

`docs/BACKLOG.md` owns open work, one row per item with the count that makes it open. No business question is open; answered rules live in `docs/business/`.
