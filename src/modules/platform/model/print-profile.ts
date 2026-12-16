import { isRecord } from "./record.ts";

export type CompanyProfile = {
  name: string;
  fullName: string;
  taxId: string;
  hotline: string;
  web: string;
  address: string;
  repName: string;
  repRole: string;
};

export type BankProfile = {
  account: string;
  bank: string;
  branch: string;
  owner: string;
};

export type PrintProfile = {
  company: CompanyProfile;
  bank: BankProfile;
};

export const DEFAULT_COMPANY: CompanyProfile = {
  name: "CÔNG TY MẪU",
  fullName: "CÔNG TY TNHH MẪU",
  taxId: "0000000000",
  hotline: "0900 000 000",
  web: "example.invalid",
  address: "Địa chỉ xưởng mẫu",
  repName: "Người đại diện",
  repRole: "Giám đốc",
};

export const DEFAULT_BANK: BankProfile = {
  account: "000000000000",
  bank: "Ngân hàng mẫu",
  branch: "Chi nhánh mẫu",
  owner: DEFAULT_COMPANY.name,
};

function pickString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0
    ? value
    : fallback;
}

/** Parse PRINT_PROFILE_JSON safely with neutral placeholder fallbacks. */
export function parsePrintProfile(raw?: string): PrintProfile {
  if (!raw) {
    return {
      company: { ...DEFAULT_COMPANY },
      bank: { ...DEFAULT_BANK },
    };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const root = isRecord(parsed) ? parsed : {};
    const c = isRecord(root.company) ? root.company : {};
    const b = isRecord(root.bank) ? root.bank : {};
    const company: CompanyProfile = {
      name: pickString(c.name, DEFAULT_COMPANY.name),
      fullName: pickString(c.fullName, DEFAULT_COMPANY.fullName),
      taxId: pickString(c.taxId, DEFAULT_COMPANY.taxId),
      hotline: pickString(c.hotline, DEFAULT_COMPANY.hotline),
      web: pickString(c.web, DEFAULT_COMPANY.web),
      address: pickString(c.address, DEFAULT_COMPANY.address),
      repName: pickString(c.repName, DEFAULT_COMPANY.repName),
      repRole: pickString(c.repRole, DEFAULT_COMPANY.repRole),
    };
    const bank: BankProfile = {
      account: pickString(b.account, DEFAULT_BANK.account),
      bank: pickString(b.bank, DEFAULT_BANK.bank),
      branch: pickString(b.branch, DEFAULT_BANK.branch),
      owner: pickString(b.owner, company.name),
    };
    return { company, bank };
  } catch {
    return {
      company: { ...DEFAULT_COMPANY },
      bank: { ...DEFAULT_BANK },
    };
  }
}
