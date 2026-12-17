import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: [
    "./src/modules/platform/schema.ts",
    "./src/modules/access/schema.ts",
    "./src/modules/catalog/schema.ts",
    "./src/modules/sales/schema.ts",
    "./src/modules/cash/schema.ts",
    "./src/modules/inventory/schema.ts",
    "./src/modules/supply/schema.ts",
    "./src/modules/production/schema.ts",
  ],
  out: "./drizzle",
});
