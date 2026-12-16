# Labels

A label is an en/vi pair. `docs/business/glossary.md` decides it, in plain prose for a
reader, and `src/labels/labels.ts` is generated from that file.

## What owns what

| Path                        | Owns                                                                                                       |
| :-------------------------- | :--------------------------------------------------------------------------------------------------------- |
| `docs/business/glossary.md` | The label: its code, the exact Vietnamese text, and the meaning. The only source.                          |
| `scripts/gen-labels.mjs`    | Reads the glossary and writes the registry. `pnpm labels` runs it; `pnpm check` fails when the two differ. |
| `src/labels/labels.ts`      | Generated. Do not edit it by hand.                                                                         |
| `src/labels/index.ts`       | The only import entry point: `labelFor`, `labelMap`, and their types.                                      |

A row whose Label cell is `-` declares a concept with no printed text and produces no
registry entry.

```ts
import { labelFor, labelMap } from "../../../labels/index.ts";
```

`labelMap("quotation_state")` returns the namespace object, so a module label file can
type it against its own union and TypeScript proves coverage:

```ts
export const QUOTATION_STATE_LABEL: Record<QuotationState, string> =
  labelMap("quotation_state");
```

A union member with no row fails `tsc` at that line. That is the coverage check.

## Add a label

1. Add the row to the glossary section that owns the concept.
2. Run `pnpm labels`.
3. Call `labelFor(namespace, code)` at the view.
4. `pnpm check`.

## Rename a label

1. Edit the text in the glossary row.
2. Run `pnpm labels` and `pnpm check`. A browser spec that asserts the old text fails
   until it is updated, which is the outside observer that catches a rename nobody
   approved.
