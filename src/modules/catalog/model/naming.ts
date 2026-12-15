/** Internal UI display name: short `name`, falling back to `full_name` when blank. */
export function shortName(
  name: string | null | undefined,
  fullName?: string | null | undefined,
): string {
  const short = (name ?? "").trim();
  if (short !== "") return short;
  return (fullName ?? "").trim();
}

/** External document/CSV name: `full_name`, falling back to short `name` when blank. */
export function externalName(
  fullName: string | null | undefined,
  name: string | null | undefined,
): string {
  const full = (fullName ?? "").trim();
  if (full !== "") return full;
  return (name ?? "").trim();
}
