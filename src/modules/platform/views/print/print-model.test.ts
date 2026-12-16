import { describe, expect, it } from "vitest";

import {
  DEFAULT_BANK,
  DEFAULT_COMPANY,
  parsePrintProfile,
} from "../../model/print-profile.ts";

import {
  BANK,
  COMPANY,
  hydratePrintProfile,
  CONTRACT_TERMS,
  CONTRACT_TERMS_READY_MADE,
  customPayments,
  fmtVND,
  NOTES_CUSTOM,
  NOTES_READY_MADE,
  numberToVietnameseWords,
  readyMadePayments,
  VAT_RATE_PERCENT,
  vatLabel,
} from "./print-model.ts";

describe("numberToVietnameseWords", () => {
  it("reads zero and small numbers", () => {
    expect(numberToVietnameseWords(0)).toBe("không");
    expect(numberToVietnameseWords(15)).toBe("mười lăm");
    expect(numberToVietnameseWords(21)).toBe("hai mươi mốt");
    expect(numberToVietnameseWords(105)).toBe("một trăm lẻ năm");
  });

  it("reads document-scale amounts with scales", () => {
    expect(numberToVietnameseWords(54_000_000)).toBe("năm mươi bốn triệu");
    expect(numberToVietnameseWords(1_000_005)).toBe("một triệu lẻ năm");
    expect(numberToVietnameseWords(108_000_000)).toBe("một trăm lẻ tám triệu");
  });

  it("keeps zero-hundred digits explicit inside non-zero groups", () => {
    expect(numberToVietnameseWords(1_005_000_000)).toBe(
      "một tỷ không trăm lẻ năm triệu",
    );
    expect(numberToVietnameseWords(1_050_000_005)).toBe(
      "một tỷ không trăm năm mươi triệu lẻ năm",
    );
    expect(numberToVietnameseWords(1_015_000)).toBe(
      "một triệu không trăm mười lăm nghìn",
    );
    expect(numberToVietnameseWords(37_098_000)).toBe(
      "ba mươi bảy triệu không trăm chín mươi tám nghìn",
    );
  });

  it("skips all-zero middle scales per the house convention", () => {
    expect(numberToVietnameseWords(1_000_000_005)).toBe("một tỷ lẻ năm");
    expect(numberToVietnameseWords(1_000_000)).toBe("một triệu");
  });
});

describe("print money helpers", () => {
  it("pins the statutory VAT rate and label", () => {
    expect(VAT_RATE_PERCENT).toBe(8);
    expect(vatLabel(VAT_RATE_PERCENT)).toBe("VAT 8%");
    expect(fmtVND(54_000_000)).toBe("54.000.000");
  });

  it("splits ready-made payments 50/50 over the VAT-inclusive total", () => {
    const [first, second] = readyMadePayments(50_000_000, 8);
    expect(first?.label).toContain("Đợt 1");
    expect(first?.detail).toContain(fmtVND(27_000_000));
    expect(second?.detail).toContain(fmtVND(27_000_000));
  });

  it("adds 100% of the shaft fee to the first custom payment only", () => {
    const [first, second] = customPayments(50_000_000, 10_000_000, 8);
    expect(first?.detail).toContain("100% tiền trục");
    expect(first?.detail).toContain(fmtVND(27_000_000));
    expect(first?.detail).toContain(fmtVND(10_800_000));
    expect(second?.detail).toContain(fmtVND(27_000_000));
    expect(second?.detail).not.toContain("tiền trục");
  });

  it("omits the shaft clause when there is no cylinder fee", () => {
    const [first] = customPayments(50_000_000, 0, 8);
    expect(first?.detail).not.toContain("tiền trục");
  });
});

describe("print wording blocks", () => {
  it("keeps both note sets and both contract term sets", () => {
    expect(NOTES_CUSTOM.length).toBeGreaterThan(0);
    expect(NOTES_READY_MADE.length).toBeGreaterThan(0);
    expect(CONTRACT_TERMS.length).toBe(5);
    expect(CONTRACT_TERMS_READY_MADE.length).toBe(5);
  });

  it("carries the company bank account in the contract terms", () => {
    expect(CONTRACT_TERMS.join(" ")).toContain(BANK.account);
    expect(CONTRACT_TERMS_READY_MADE.join(" ")).toContain(BANK.account);
  });
});

describe("print profile hydration", () => {
  it("falls back to neutral defaults on missing or invalid JSON", () => {
    expect(parsePrintProfile(undefined).company).toEqual(DEFAULT_COMPANY);
    expect(parsePrintProfile("{bad-json").bank).toEqual(DEFAULT_BANK);
  });

  it("hydrates COMPANY, BANK, and contract terms in place", () => {
    const custom = parsePrintProfile(
      JSON.stringify({
        company: { name: "ACME PACK", web: "acme.example" },
        bank: {
          account: "999888777",
          bank: "TestBank",
          branch: "HN",
          owner: "ACME PACK",
        },
      }),
    );
    hydratePrintProfile(custom);
    expect(COMPANY.name).toBe("ACME PACK");
    expect(BANK.account).toBe("999888777");
    expect(CONTRACT_TERMS.join(" ")).toContain("999888777");
    expect(CONTRACT_TERMS_READY_MADE.join(" ")).toContain("999888777");
    hydratePrintProfile({
      company: { ...DEFAULT_COMPANY },
      bank: { ...DEFAULT_BANK },
    });
  });
});
