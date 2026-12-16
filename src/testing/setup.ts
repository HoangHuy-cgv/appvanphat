import { afterAll } from "vitest";

import { removeTemporaryDatabases } from "./db.ts";

afterAll(removeTemporaryDatabases);
