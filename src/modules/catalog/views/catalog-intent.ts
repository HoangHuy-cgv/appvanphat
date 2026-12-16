type CatalogIntent = {
  method: "POST" | "PATCH";
  path: (id: string) => string;
  historyBase?: string;
  body?: (form: FormData) => string;
};

export type CatalogIntentTable = Record<string, CatalogIntent>;
