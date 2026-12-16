import type { PrintJobView, PurchaseOrderView } from "./types.ts";
import {
  formatDong,
  formatNumber as formatPlatformNumber,
} from "../../platform/public.ts";

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0";
  return formatPlatformNumber(value);
}

export function formatMoney(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount))
    return "0 đ";
  return formatDong(amount);
}

export function purchaseOrderTone(
  state: PurchaseOrderView["state"],
): "warning" | "success" | "danger" | "muted" {
  switch (state) {
    case "ordered":
    case "partial_receipt":
      return "warning";
    case "received":
      return "success";
    case "cancel":
      return "danger";
    default:
      return "muted";
  }
}

export function printJobTone(
  state: PrintJobView["state"],
): "warning" | "success" | "danger" | "muted" | "info" {
  switch (state) {
    case "job_draft":
      return "muted";
    case "sent":
      return "info";
    case "partial":
      return "warning";
    case "closed":
      return "success";
    case "cancel":
      return "danger";
    default:
      return "muted";
  }
}
