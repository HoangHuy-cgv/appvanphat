import type { Env } from "../src/modules/platform/public.ts";
import { purgeExpiredMedia } from "../src/modules/platform/public.ts";
import { createApp, type ModuleRoutes } from "./app.ts";

const discovered = Object.entries(
  import.meta.glob<ModuleRoutes>("../src/modules/*/routes.ts", { eager: true }),
)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([, module]) => module);

const app = createApp(discovered);

export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) =>
    app.fetch(request, env, ctx),
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      purgeExpiredMedia(env).then(
        (summary) =>
          console.log(`media retention sweep: ${JSON.stringify(summary)}`),
        (error) =>
          console.error(`media retention sweep failed: ${String(error)}`),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
