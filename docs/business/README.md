# Factory operating model & domain architecture

Operational truth and domain boundary map for Bao bì Vạn Phát packaging factory. Each concept has one owner file; read the owner, not a copy. All schemas, validations, and agent decisions MUST conform to it, with zero speculative abstractions.

---

## Operating model in one screen

| Concept                                                                                        | Owner                                                |
| :--------------------------------------------------------------------------------------------- | :--------------------------------------------------- |
| Operating scale: 5–10 staff, 1–10 sales orders/day, 1–20 delivery notes/day, 5–10 office users | this row                                             |
| Roles, the action matrix, and screen access                                                    | [roles.md](roles.md) §1, §2, §3                      |
| The four product groups, sourcing, and subcontracting                                          | [catalog.md](catalog.md) §1, [flow.md](flow.md) §2.2 |
| Quotation → sales order → work order → delivery                                                | [flow.md](flow.md)                                   |
| Buying, stock, silk printing, production math                                                  | [supply.md](supply.md)                               |
| Cash vouchers, categories, gates, refunds, blowing machine                                     | [money.md](money.md)                                 |
| Labels, units, and refusal text                                                                | [glossary.md](glossary.md)                           |

The method is Musk Minimalism (question and subtract before adding) plus state machines, type-driven invariants, and prove-it-works. ERPNext v16 `DocType` names are the vocabulary for the documents.
