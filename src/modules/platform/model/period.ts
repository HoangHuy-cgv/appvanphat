import { isOneOf } from "./record.ts";

export const HISTORY_PERIODS = ["month", "last_month", "all"] as const;
export const INVENTORY_PERIODS = [
  "month",
  "last_month",
  "week",
  "today",
  "all",
] as const;
export const LEDGER_PERIODS = ["today", ...HISTORY_PERIODS] as const;

export type TimePeriod = (typeof INVENTORY_PERIODS)[number];

export function resolvePeriod<T extends TimePeriod>(
  params: URLSearchParams,
  periods: readonly T[],
): T | "month" {
  const value = params.get("period");
  return value !== null && isOneOf(periods, value) ? value : "month";
}

const PERIOD_ZONE = "Asia/Ho_Chi_Minh";
const PERIOD_ZONE_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;
const MONDAY_OFFSET = 6;

const LOCAL_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: PERIOD_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function localDay(at: Date): { year: number; month: number; day: number } {
  if (Number.isNaN(at.getTime()))
    throw new Error("a period window needs a real instant");
  const parts = LOCAL_DAY.formatToParts(at);
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function localMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - PERIOD_ZONE_OFFSET_MS);
}

export function periodWindow(
  period: TimePeriod,
  at: Date,
): { from: Date | null; to: Date } {
  if (period === "all") return { from: null, to: at };
  const { year, month, day } = localDay(at);
  if (period === "last_month") {
    return {
      from: localMidnight(year, month - 1, 1),
      to: new Date(localMidnight(year, month, 1).getTime() - 1),
    };
  }
  const midnight = localMidnight(year, month, day);
  if (period === "today") return { from: midnight, to: at };
  if (period === "month")
    return { from: localMidnight(year, month, 1), to: at };
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const back = (weekday + MONDAY_OFFSET) % WEEK_DAYS;
  return { from: new Date(midnight.getTime() - back * DAY_MS), to: at };
}

export function periodSeconds(
  params: URLSearchParams,
  periods: readonly TimePeriod[],
  now = new Date(),
) {
  const { from, to } = periodWindow(resolvePeriod(params, periods), now);
  return from === null
    ? null
    : {
        from: Math.floor(from.getTime() / 1000),
        until: Math.floor(to.getTime() / 1000) + 1,
      };
}
