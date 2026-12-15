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
