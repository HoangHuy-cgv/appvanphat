import { useSearchParams } from "react-router";

import { labelFor } from "../../../labels/index.ts";
import {
  HISTORY_PERIODS,
  resolvePeriod,
  type TimePeriod,
} from "../model/period.ts";

export function PeriodChips({
  periods = HISTORY_PERIODS,
}: {
  periods?: readonly TimePeriod[];
}) {
  const [params, setParams] = useSearchParams();
  const period = resolvePeriod(params, periods);
  return (
    <div
      className="seg-group"
      role="group"
      aria-label={labelFor("field", "stock_period")}
    >
      {periods.map((id) => (
        <button
          key={id}
          type="button"
          className="seg-btn"
          aria-pressed={period === id}
          onClick={() =>
            setParams((current) => {
              const next = new URLSearchParams(current);
              next.set("period", id);
              next.delete("page");
              return next;
            })
          }
        >
          {labelFor("time_span", id)}
        </button>
      ))}
    </div>
  );
}

export function periodPath(
  path: string,
  request?: Request,
  extra: readonly string[] = [],
): string {
  if (request === undefined) return path;
  const params = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of ["period", ...extra]) {
    const value = params.get(key);
    if (value !== null) query.set(key, value);
  }
  return query.size === 0 ? path : path + "?" + query;
}
