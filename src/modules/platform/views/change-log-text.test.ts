import { describe, expect, it } from "vitest";

import { changeFieldLabel, changeValueText } from "./change-log-text.ts";

describe("history field labels", () => {
  it("names lifecycle and commercial fields in concise Vietnamese", () => {
    expect(changeFieldLabel("state", "sales_order")).toBe("Trạng thái");
    expect(changeFieldLabel("status", "partner")).toBe("Trạng thái");
    expect(changeFieldLabel("order_type", "sales_order")).toBe("Loại đơn");
    expect(changeFieldLabel("route", "sales_order_line")).toBe("Tuyến hàng");
    expect(changeFieldLabel("payment_mode", "sales_order")).toBe(
      "Hình thức trả",
    );
    expect(changeFieldLabel("name", "partner")).toBe("Tên");
    expect(changeFieldLabel("note", "sales_order")).toBe("Ghi chú");
  });

  it("keeps entity-specific names apart", () => {
    expect(changeFieldLabel("full_name", "material")).toBe("Tên đầy đủ");
    expect(changeFieldLabel("full_name", "partner")).toBe("Tên pháp lý đầy đủ");
    expect(changeFieldLabel("full_name", "product")).toBe(
      "Tên đầy đủ (chứng từ)",
    );
  });

  it("names line, allocation, and file fields", () => {
    expect(changeFieldLabel("line", "sales_order_line")).toBe("Dòng hàng");
    expect(changeFieldLabel("added", "purchase_order_line")).toBe("Thêm dòng");
    expect(changeFieldLabel("removed", "purchase_order_line")).toBe("Gỡ dòng");
    expect(changeFieldLabel("allocation", "cash_voucher")).toBe("Phân bổ");
    expect(changeFieldLabel("allocation_unlink", "cash_voucher")).toBe(
      "Gỡ phân bổ",
    );
    expect(changeFieldLabel("design_file_key", "sales_order_line")).toBe(
      "Tệp thiết kế",
    );
    expect(changeFieldLabel("lockout", "employee")).toBe("Khóa tài khoản");
    expect(changeFieldLabel("password_reset", "employee")).toBe(
      "Đặt lại mật khẩu",
    );
  });

  it("leaves unknown fields untouched", () => {
    expect(changeFieldLabel("some_future_field", "sales_order")).toBe(
      "some_future_field",
    );
  });
});

describe("history values", () => {
  it("renders document states per entity", () => {
    expect(changeValueText("state", "draft", "sales_order")).toBe("Chờ cọc");
    expect(changeValueText("state", "sale", "sales_order")).toBe("Đã chốt");
    expect(changeValueText("state", "draft", "work_order")).toBe("Nháp lệnh");
    expect(changeValueText("state", "draft", "cash_voucher")).toBe("Nháp");
    expect(changeValueText("state", "draft", "sales_tool_charge")).toBe(
      "Chờ duyệt",
    );
    expect(changeValueText("state", "posted", "cash_voucher")).toBe(
      "Đã ghi sổ",
    );
    expect(changeValueText("state", "cancel", "sales_order")).toBe("Đã hủy");
    expect(changeValueText("state", "pending_price", "quotation")).toBe(
      "Chờ tính giá",
    );
    expect(changeValueText("state", "converted", "quotation")).toBe(
      "Đã chuyển đơn",
    );
    expect(changeValueText("state", "ordered", "purchase_order")).toBe(
      "Đã đặt",
    );
    expect(changeValueText("state", "receipt_done", "receipt")).toBe("Đã nhập");
    expect(changeValueText("state", "sent", "print_job")).toBe("Đã gửi");
  });

  it("renders statuses, roles, and access values", () => {
    expect(changeValueText("status", "active", "employee")).toBe("Hoạt động");
    expect(changeValueText("status", "active", "partner")).toBe("Đang dùng");
    expect(changeValueText("status", "inactive", "product")).toBe("Đã ngưng");
    expect(changeValueText("role", "sales", "employee")).toBe("Kinh doanh");
    expect(changeValueText("role", "director", "employee")).toBe("Giám đốc");
    expect(changeValueText("lockout", "locked", "employee")).toBe("Bị khóa");
    expect(changeValueText("lockout", "unlocked", "employee")).toBe("Mở khóa");
    expect(changeValueText("password_reset", "reset", "employee")).toBe(
      "Đặt lại mật khẩu",
    );
  });

  it("renders commercial codes", () => {
    expect(changeValueText("payment_mode", "prepaid", "sales_order")).toBe(
      "Trả trước",
    );
    expect(changeValueText("payment_mode", "credit", "partner")).toBe(
      "Công nợ",
    );
    expect(changeValueText("customer_payment_mode", "credit", "partner")).toBe(
      "Công nợ",
    );
    expect(changeValueText("order_type", "reprint", "sales_order")).toBe(
      "Tái bản",
    );
    expect(changeValueText("route", "in_house", "sales_order_line")).toBe(
      "Tự sản xuất",
    );
    expect(changeValueText("supplier_kind", "silk", "partner")).toBe(
      "Cơ sở in lụa",
    );
    expect(changeValueText("unit", "kg", "material")).toBe("kg");
    expect(changeValueText("unit", "van_phat", "purchase_order")).toBe(
      "Vạn Phát",
    );
    expect(changeValueText("buyer", "tue_nhi", "blowing_film_sale")).toBe(
      "Tuệ Nhi",
    );
    expect(changeValueText("account", "cash", "cash_voucher")).toBe("Tiền mặt");
    expect(changeValueText("location", "kien_tam", "print_tool")).toBe(
      "Kiến Tâm",
    );
  });

  it("renders product spec codes", () => {
    expect(changeValueText("product_group", "tui_ngcs", "product")).toBe(
      "Túi NGCS",
    );
    expect(changeValueText("print_type", "rotogravure", "product")).toBe(
      "In trục",
    );
    expect(changeValueText("colour", "red", "product")).toBe("Đỏ");
    expect(
      changeValueText("features", "fold_over_header,hang_hole", "product"),
    ).toBe("Ép đầu gập, Lỗ treo");
    expect(changeValueText("claim", "cut", "work_order")).toBe("Cắt túi");
  });

  it("renders booleans, sentinels, and compounds", () => {
    expect(changeValueText("invoiced", "true", "print_job")).toBe("Đã xuất");
    expect(changeValueText("invoiced", "false", "print_job")).toBe("Chưa xuất");
    expect(changeValueText("must_change_password", "true", "employee")).toBe(
      "Bật",
    );
    expect(changeValueText("priority", "1", "work_order")).toBe("Bật");
    expect(changeValueText("priority", "0", "work_order")).toBe("Tắt");
    expect(changeValueText("allocation", "edited", "cash_voucher")).toBe(
      "Đã sửa",
    );
    expect(changeValueText("edit", "lines", "purchase_order")).toBe(
      "Dòng hàng",
    );
    expect(
      changeValueText("state", "cancel: khách đổi mẫu", "sales_tool_charge"),
    ).toBe("Đã hủy: khách đổi mẫu");
    expect(changeValueText("design_file_key", "designs/a.pdf", null)).toBe(
      "Đã có tệp",
    );
    expect(changeValueText("proof_photo_key", "proofs/b.jpg", null)).toBe(
      "Đã có ảnh",
    );
  });

  it("passes free text through untouched", () => {
    expect(changeValueText("name", "An Phát mới", "partner")).toBe(
      "An Phát mới",
    );
    expect(changeValueText("quantity", "120", "sales_order_line")).toBe("120");
    expect(changeValueText("note", "giao buổi sáng", "sales_order")).toBe(
      "giao buổi sáng",
    );
    expect(changeValueText("pause", "hỏng dao", "work_order")).toBe("hỏng dao");
    expect(changeValueText("tax_code", "0312345678", "partner")).toBe(
      "0312345678",
    );
    expect(changeValueText("quantity", null, "sales_order_line")).toBe("—");
  });
});
