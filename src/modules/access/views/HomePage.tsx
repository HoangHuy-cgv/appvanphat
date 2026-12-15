import { redirect, useOutletContext } from "react-router";

import { isMobileViewport } from "../../platform/public.ts";
import { readMe } from "./me-cache.ts";
import { defaultScreenPath } from "./screens.ts";
import type { Me } from "./ShellLayout.tsx";

export async function homeLoader() {
  const me = await readMe();
  if (isMobileViewport()) throw redirect("/overview");
  const targetPath = defaultScreenPath(me);
  if (targetPath !== undefined) throw redirect(targetPath);
  return null;
}

export default function HomePage() {
  const me = useOutletContext<Me>();
  return (
    <div className="page page--home">
      <header className="page__header">
        <h1 className="page__title sr-only" data-testid="home-title">
          Trang chủ
        </h1>
        <p className="page__role">
          Xin chào, {me.employee.name} · {me.employee.roleLabel}
        </p>
      </header>
    </div>
  );
}
