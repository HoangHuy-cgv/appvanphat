// Compatibility shim for views/material/Drawers.tsx (non-UI PR: views untouched).
// Canonical helpers live in platform/model/record.ts; delete this shim when the
// views import is migrated.
export { isOneOf } from "../../platform/model/record.ts";
