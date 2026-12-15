import { Link, useOutletContext } from "react-router";

import type { Me, ScreenCode } from "../../access/public.ts";
import { labelFor } from "../../../labels/index.ts";

type ScreenLink = {
  screen: ScreenCode;
  path: string;
  label: string;
  secondary?: { path: string; label: string }[];
};

function linksFor(me: Me): ScreenLink[] {
  const images: ScreenLink[] = [];
  if (me.screens.includes("sales")) {
    images.push({
      screen: "sales",
      path: "/sales",
      label: labelFor("screen", "sales"),
    });
  }
  if (me.screens.includes("money")) {
    images.push({
      screen: "money",
      path: "/money",
      label: labelFor("screen", "money"),
    });
  }
  if (me.screens.includes("quotations")) {
    images.push({
      screen: "quotations",
      path: "/quotations",
      label: labelFor("screen", "quotations"),
    });
  }
  if (me.screens.includes("purchase")) {
    images.push({
      screen: "purchase",
      path: "/purchase",
      label: labelFor("screen", "purchase"),
    });
  }
  if (me.screens.includes("inventory")) {
    images.push({
      screen: "inventory",
      path: "/inventory",
      label: labelFor("screen", "inventory"),
    });
  }
  if (me.screens.includes("delivery")) {
    images.push({
      screen: "delivery",
      path: "/delivery",
      label: labelFor("screen", "delivery"),
    });
  }
  if (me.screens.includes("blowing")) {
    const secondary = [
      {
        path: "/blowing-documents",
        label: labelFor("screen", "blowing_documents"),
      },
    ];
    if (me.screens.includes("inventory")) {
      secondary.push({
        path: "/blowing-inventory",
        label: labelFor("screen", "blowing_inventory"),
      });
    }
    images.push({
      screen: "blowing",
      path: "/blowing",
      label: labelFor("screen", "blowing_cashbook"),
      secondary,
    });
  }
  if (me.screens.includes("catalog")) {
    images.push({
      screen: "catalog",
      path: "/catalog",
      label: labelFor("screen", "catalog"),
    });
  }
  return images;
}

export default function MobileMore() {
  const me = useOutletContext<Me>();
  const links = linksFor(me);
  return (
    <div
      className="page mobile-page mobile-more-page"
      data-testid="mobile-more-page"
    >
      <h1 className="page__title" data-testid="mobile-more-title">
        {labelFor("mobile", "more")}
      </h1>
      <p className="mobile-more-banner">
        {labelFor("mobile", "read_only_banner")}
      </p>
      <nav className="mobile-more-list" aria-label={labelFor("mobile", "more")}>
        {links.map((link) => (
          <div key={link.screen} className="mobile-more-item">
            <Link
              to={link.path}
              className="mobile-more-link"
              data-testid={`mobile-more-link-${link.screen}`}
            >
              <span>{link.label}</span>
              <span aria-hidden="true">→</span>
            </Link>
            {link.secondary?.map((entry) => (
              <Link
                key={entry.path}
                to={entry.path}
                className="mobile-more-sublink"
                data-testid={`mobile-more-sublink-${entry.path.replaceAll("/", "")}`}
              >
                <span>{entry.label}</span>
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}
