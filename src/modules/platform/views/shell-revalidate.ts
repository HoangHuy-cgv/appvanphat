import type { ShouldRevalidateFunctionArgs } from "react-router";

export function shellShouldRevalidate({
  actionResult,
  currentUrl,
  defaultShouldRevalidate,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs): boolean {
  if ((actionResult as { error?: string } | null)?.error === "offline")
    return false;
  if (formMethod !== undefined) return false;
  const sameUrl =
    currentUrl.pathname + currentUrl.search ===
    nextUrl.pathname + nextUrl.search;
  return sameUrl && defaultShouldRevalidate;
}
