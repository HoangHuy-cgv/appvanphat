import { Link } from "react-router";

import type { ScreenCode } from "../model/roles.ts";
import { LABEL, SCREEN_LABEL, TERM } from "./labels.ts";

export default function ScreenRefusal({ screen }: { screen: ScreenCode }) {
  return (
    <div className="page" data-testid="screen-refusal" data-screen={screen}>
      <header className="page__header">
        <h1 className="page__title">{SCREEN_LABEL[screen]}</h1>
      </header>
      <section className="card">
        <p
          className="strip strip--danger"
          role="alert"
          data-testid="screen-refusal-message"
        >
          {LABEL.no_permission}
        </p>
        <Link
          className="button"
          to="/"
          aria-label={TERM.back_to_home}
          title={TERM.back_to_home}
          data-testid="screen-refusal-back"
        >
          ← {TERM.back_to_home}
        </Link>
      </section>
    </div>
  );
}
