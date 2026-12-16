let preloader: (() => Promise<unknown>) | null = null;
let pending: Promise<void> | null = null;

export function registerScreenPreloader(load: () => Promise<unknown>): void {
  preloader = load;
  pending = null;
}

export function preloadDefaultScreen(): void {
  if (preloader === null || pending !== null) return;
  pending = preloader().then(
    () => undefined,
    () => undefined,
  );
}

const screens = new Map<string, () => Promise<unknown>>();
const loaded = new Set<string>();

export function registerRoutePreloader(
  path: string,
  load: () => Promise<unknown>,
): void {
  screens.set(path, load);
}

export function preloadRoute(path: string): void {
  const load = screens.get(path);
  if (load === undefined || loaded.has(path)) return;
  loaded.add(path);
  void load().catch(() => loaded.delete(path));
}

export function preloadRoutes(paths: readonly string[]): void {
  const load = () => paths.forEach(preloadRoute);
  const browser: typeof globalThis & {
    scheduler?: {
      postTask(
        task: () => void,
        options: { priority: "background" },
      ): Promise<void>;
    };
  } = globalThis;
  const taskScheduler = browser.scheduler;
  if (taskScheduler === undefined) queueMicrotask(load);
  else void taskScheduler.postTask(load, { priority: "background" });
}
