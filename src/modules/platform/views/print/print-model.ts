import { apiFetch } from "../read-json.ts";
import {
  DEFAULT_BANK,
  DEFAULT_COMPANY,
  parsePrintProfile,
  type BankProfile,
  type CompanyProfile,
  type PrintProfile,
} from "../../model/print-profile.ts";

export type { BankProfile, CompanyProfile, PrintProfile };

export type PaymentLine = { label: string; detail: string };

export const COMPANY: CompanyProfile = { ...DEFAULT_COMPANY };

export const BANK: BankProfile = { ...DEFAULT_BANK };

export const VAT_RATE_PERCENT = 8;

export const fmtVND = (n: number): string =>
  Math.round(n).toLocaleString("vi-VN");

export const vatLabel = (ratePercent: number): string => `VAT ${ratePercent}%`;

export const NOTES_CUSTOM = [
  "Sản xuất từ đầu: khắc trục in ống đồng theo số màu của file duyệt, ghép màng, chia cuộn, cắt túi.",
  "Khắc trục 05 – 07 ngày làm việc kể từ ngày duyệt file.",
  "Màu in đạt tối thiểu 8/10 so với mẫu duyệt.",
  "Dung sai sản xuất tối đa ±20% (cho phép thiếu hoặc vượt), quyết toán theo số lượng thực xuất.",
  "Giao hàng 17 – 22 ngày làm việc sau khi xong trục và duyệt mẫu (trừ Thứ 7, Chủ nhật, ngày lễ).",
  "Quý khách chịu hoàn toàn trách nhiệm pháp lý về bản quyền thiết kế in ấn.",
  "Nhận hàng trong 05 ngày kể từ thông báo; lưu kho miễn phí 30 ngày, quá hạn Bên bán toàn quyền xử lý, không hoàn cọc.",
] as const;

export const NOTES_READY_MADE = [
  "Hàng có sẵn (phôi nền in trục, in lụa thương hiệu theo mẫu duyệt).",
  "Màu in đạt tối thiểu 8/10 so với mẫu duyệt.",
  "Giao đúng số lượng đặt, không áp dụng dung sai.",
  "Giao hàng 06 – 08 ngày làm việc kể từ ngày duyệt mẫu (trừ Thứ 7, Chủ nhật, ngày lễ).",
  "Mọi thay đổi sau khi duyệt mẫu, Quý khách chịu 100% chi phí phát sinh.",
  "Quý khách chịu hoàn toàn trách nhiệm pháp lý về bản quyền thiết kế in ấn.",
  "Lưu kho miễn phí 09 ngày; quá hạn Bên bán toàn quyền xử lý, không hoàn cọc.",
] as const;

function buildBankPaymentClause(bank: BankProfile): string {
  return `Tài khoản nhận thanh toán: ${bank.account} – ${bank.bank} ${bank.branch}; Chủ tài khoản: ${bank.owner}.`;
}

export function buildContractTerms(
  readyMade = false,
  bank: BankProfile = BANK,
): string[] {
  const bankLine = buildBankPaymentClause(bank);
  if (readyMade) {
    return [
      "Tiêu chuẩn & Dung sai: Hàng có sẵn (phôi nền in trục, in lụa thương hiệu), màu in đạt tối thiểu 8/10 so với mẫu duyệt. Giao đúng số lượng đặt, không áp dụng dung sai.",
      "Thời gian & Giao nhận: 06 – 08 ngày làm việc kể từ ngày duyệt mẫu (trừ Thứ 7, Chủ nhật, ngày lễ), giao tại địa chỉ Bên B đăng ký.",
      "Tiến độ thanh toán: Đợt 1 cọc 50% tiền hàng khi duyệt mẫu; Đợt 2 tất toán phần còn lại theo Thông báo thanh toán (tính trên số lượng hoàn thành thực tế) trước khi giao hàng.",
      bankLine,
      "Bản quyền & Hiệu lực: Bên B chịu hoàn toàn trách nhiệm pháp lý về nhãn hiệu và bản quyền thiết kế in ấn. Hợp đồng lập thành 02 bản có giá trị như nhau, hiệu lực từ ngày ký.",
    ];
  }
  return [
    "Tiêu chuẩn & Dung sai: Hàng mới 100%, màu in đạt tối thiểu 8/10 so với mẫu duyệt. Dung sai sản xuất tối đa ±20% (cho phép thiếu hoặc vượt), quyết toán theo số lượng thực xuất.",
    "Thời gian & Giao nhận: Khắc trục 05 – 07 ngày làm việc; sản xuất và giao tại địa chỉ Bên B đăng ký trong 17 – 22 ngày làm việc sau khi xong trục và duyệt mẫu (trừ Thứ 7, Chủ nhật, ngày lễ).",
    "Tiến độ thanh toán: Đợt 1 cọc 50% tiền hàng và 100% tiền trục khi ký hợp đồng, duyệt file in; Đợt 2 tất toán phần còn lại theo Thông báo thanh toán (tính trên số lượng hoàn thành thực tế) trước khi giao hàng.",
    bankLine,
    "Bản quyền & Hiệu lực: Bên B chịu hoàn toàn trách nhiệm pháp lý về nhãn hiệu và bản quyền thiết kế in ấn. Hợp đồng lập thành 02 bản có giá trị như nhau, hiệu lực từ ngày ký.",
  ];
}

export const CONTRACT_TERMS: string[] = buildContractTerms(false, BANK);

export const CONTRACT_TERMS_READY_MADE: string[] = buildContractTerms(
  true,
  BANK,
);

/** Hydrate COMPANY, BANK, and contract terms from runtime profile. */
export function hydratePrintProfile(profile: PrintProfile): void {
  Object.assign(COMPANY, profile.company);
  Object.assign(BANK, profile.bank);
  CONTRACT_TERMS.splice(
    0,
    CONTRACT_TERMS.length,
    ...buildContractTerms(false, BANK),
  );
  CONTRACT_TERMS_READY_MADE.splice(
    0,
    CONTRACT_TERMS_READY_MADE.length,
    ...buildContractTerms(true, BANK),
  );
}

let loadedProfile = false;
let inflightProfile: Promise<void> | null = null;

/** Fetch authenticated /api/print-profile once in browser sessions. */
export function loadPrintProfileOnce(): Promise<void> {
  if (loadedProfile || typeof window === "undefined") {
    return Promise.resolve();
  }
  if (inflightProfile !== null) return inflightProfile;
  inflightProfile = apiFetch("/api/print-profile", {
    credentials: "same-origin",
  })
    .then(async (res) => {
      if (!res.ok) return;
      const text = await res.text();
      hydratePrintProfile(parsePrintProfile(text));
      loadedProfile = true;
    })
    .catch(() => undefined)
    .finally(() => {
      inflightProfile = null;
    });
  return inflightProfile;
}

const withVat = (subtotal: number, ratePercent: number): number =>
  Math.round(subtotal * (1 + ratePercent / 100));

export const readyMadePayments = (
  subtotal: number,
  ratePercent: number,
): PaymentLine[] => {
  const half = withVat(subtotal, ratePercent) / 2;
  return [
    {
      label: "Đợt 1 (Đặt cọc)",
      detail: `Thanh toán 50% tiền hàng (${fmtVND(half)} VNĐ) ngay sau khi duyệt mẫu để tiến hành sản xuất.`,
    },
    {
      label: "Đợt 2 (Tất toán)",
      detail: `Thanh toán phần còn lại (${fmtVND(half)} VNĐ) theo Thông báo thanh toán (tính trên số lượng hoàn thành thực tế) trước khi giao hàng.`,
    },
  ];
};

export const customPayments = (
  bagSubtotal: number,
  shaftSubtotal: number,
  ratePercent: number,
): PaymentLine[] => {
  const halfBag = withVat(bagSubtotal, ratePercent) / 2;
  const fullShaft = withVat(shaftSubtotal, ratePercent);
  return [
    {
      label: "Đợt 1 (Đặt cọc)",
      detail:
        `Thanh toán 50% tiền hàng (${fmtVND(halfBag)} VNĐ)` +
        (shaftSubtotal > 0
          ? ` và 100% tiền trục (${fmtVND(fullShaft)} VNĐ)`
          : "") +
        " ngay sau khi duyệt file để làm trục và sản xuất.",
    },
    {
      label: "Đợt 2 (Tất toán)",
      detail: `Thanh toán phần còn lại (${fmtVND(halfBag)} VNĐ) theo Thông báo thanh toán (tính trên số lượng hoàn thành thực tế) trước khi giao hàng.`,
    },
  ];
};

const VN_DIGITS = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
];

const readTens = (t: number, u: number): string => {
  if (t === 0) return VN_DIGITS[u] ?? "";
  if (t === 1) {
    if (u === 0) return "mười";
    if (u === 5) return "mười lăm";
    return `mười ${VN_DIGITS[u]}`;
  }
  const stem = `${VN_DIGITS[t]} mươi`;
  if (u === 0) return stem;
  if (u === 1) return `${stem} mốt`;
  if (u === 5) return `${stem} lăm`;
  return `${stem} ${VN_DIGITS[u]}`;
};

const readHundreds = (n: number): string => {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const t = Math.floor(rest / 10);
  const u = rest % 10;
  if (h === 0) return readTens(t, u);
  const stem = `${VN_DIGITS[h]} trăm`;
  if (rest === 0) return stem;
  if (t === 0) return `${stem} lẻ ${VN_DIGITS[u]}`;
  return `${stem} ${readTens(t, u)}`;
};

const VN_SCALES = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ", "tỷ tỷ"];

const readFullGroup = (n: number): string => {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) {
    if (rest === 0) return "không trăm";
    const t = Math.floor(rest / 10);
    const u = rest % 10;
    if (t === 0) return `không trăm lẻ ${VN_DIGITS[u]}`;
    return `không trăm ${readTens(t, u)}`;
  }
  return readHundreds(n);
};

export const numberToVietnameseWords = (amount: number): string => {
  const n = Math.round(Math.abs(amount));
  if (n === 0) return "không";
  const groups: number[] = [];
  let rest = n;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0 || g === undefined) continue;
    let chunk =
      parts.length === 0 || i === 0 ? readHundreds(g) : readFullGroup(g);
    if (i === 0 && parts.length > 0 && g < 10) chunk = `lẻ ${chunk}`;
    const scale = VN_SCALES[i] ?? "";
    parts.push(scale ? `${chunk} ${scale}` : chunk);
  }
  return parts.join(" ");
};

export const capitalizeWords = (amount: number): string => {
  const w = numberToVietnameseWords(amount);
  return w.charAt(0).toUpperCase() + w.slice(1);
};
