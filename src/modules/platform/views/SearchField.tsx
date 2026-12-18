import { InlineField } from "./InlineField.tsx";

export function SearchField({
  testId,
  searchLabel,
  placeholder,
  query,
  onQuery,
}: {
  testId: string;
  searchLabel: string;
  placeholder: string;
  query: string;
  onQuery: (query: string) => void;
}) {
  return (
    <InlineField className="catalog-search">
      <input
        type="search"
        className="inline-field__input catalog-search__input"
        data-testid={testId}
        placeholder={placeholder}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        aria-label={searchLabel}
      />
    </InlineField>
  );
}
