import { seedEmployees } from "../access/public.ts";
import type { ApiRoute } from "../platform/public.ts";
import { hasImportMarker } from "../platform/public.ts";
import { resetFixtureData } from "./service/reset.ts";

export const routes: ApiRoute[] = [
  {
    method: "POST",
    path: "/api/dev/seed",
    access: "public",
    handler: async (c) => {
      if (await hasImportMarker(c.env))
        return c.json({ error: "real_data_present" }, 409);
      const seedKey = c.env.DEV_SEED_KEY;
      if (!seedKey) return c.notFound();
      if (c.req.header("x-seed-key") !== seedKey)
        return c.json({ error: "forbidden" }, 403);
      const cleared = await resetFixtureData(c.env);
      const seeded = await seedEmployees(c.env);
      const body = (await seeded.json()) as { created: number };
      return c.json(
        {
          created: body.created,
          ...cleared,
        },
        200,
      );
    },
  },
];
