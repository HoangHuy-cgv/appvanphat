import { useState, type ReactNode } from "react";

import { SearchField } from "../../platform/public.ts";
import { createSucceeded, type CatalogActionData } from "./catalog-action.ts";

/**
 * Opens the create drawer and consumes the action result that closed the previous one.
 * Consumption happens while rendering, so the success render still closes the drawer
 * (open is false) but the next open captures the same actionData and a late duplicate
 * render of that success can no longer close the drawer reopened before it landed.
 */
export function useCreateDrawer(actionData: CatalogActionData | undefined) {
  const [createOpenedOn, setCreateOpenedOn] = useState<
    CatalogActionData | undefined
  >(undefined);
  const [creating, setCreating] = useState(false);
  if (createSucceeded(createOpenedOn, actionData)) {
    setCreateOpenedOn(actionData);
    setCreating(false);
  }
  return {
    open: creating && !createSucceeded(createOpenedOn, actionData),
    openCreate: () => {
      setCreateOpenedOn(actionData);
      setCreating(true);
    },
    closeCreate: () => setCreating(false),
  };
}

export function CatalogToolbar({
  searchLabel,
  placeholder,
  query,
  onQuery,
  children,
}: {
  searchLabel: string;
  placeholder: string;
  query: string;
  onQuery: (query: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="catalog-toolbar__actions">
      <SearchField
        testId="catalog-search"
        searchLabel={searchLabel}
        placeholder={placeholder}
        query={query}
        onQuery={onQuery}
      />
      {children}
    </div>
  );
}
