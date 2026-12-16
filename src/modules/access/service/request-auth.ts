import type { Actor } from "../../platform/public.ts";

export type GuardedEmployee = {
  id: string;
  name: string;
  role: string;
  status: string;
  mustChangePassword: boolean;
};

export type GuardedAuth = {
  actor: Actor | null;
  employee: GuardedEmployee | null;
};

const guardedAuthByRequest = new WeakMap<Request, GuardedAuth>();

export function setGuardedAuth(request: Request, auth: GuardedAuth): void {
  guardedAuthByRequest.set(request, auth);
}

export function guardedAuthOf(request: Request): GuardedAuth | undefined {
  return guardedAuthByRequest.get(request);
}
