# Phase 4 — Nạp thử 6 file chuẩn hóa trên DB sạch local (dry-run)

Nguồn: bộ 6 file Sếp duyệt (`01_DOI_TAC_DUYET` … `05_THU_CHI_T12_DUYET` + `02B_VAT_TU_DUYET`,
gói `vanphat_6_files_chuan_hoa_FINAL.zip`). DB: local D1 sạch trong worktree
`baobivanphat-v3-phase4-final`, state riêng `.cloudflare/state-phase4-6files`,
`.cloudflare/state` thật không đụng tới, **0 ghi vào production** (`measured`).

Cách nạp: `scripts/phase4-6files-convert.mjs` (6 file → JSON) +
`scripts/phase4-6files-import.mjs` (JSON → DB qua explorer local, idempotent bằng `import_marker`).

## Kết quả chạy thật (`measured`)

- Lần 1: `IMPORT OK` — mọi kiểm tra PASS.
- Lần 2 (không `--rebuild`): `IDEMPOTENT OK — second run wrote nothing, totals identical`.
- Lần sửa F1/F2/F8 (2026-12-10, DB sạch local mới `.cloudflare/state-phase4-490m`):
  `IMPORT OK` 27/27 PASS gồm AP Tuệ Nhi 1.253.549.509đ (chênh 0), AP cuối kỳ
  3.154.265.654đ (chênh +1đ làm tròn), Trang Tín 490.191.322đ (chênh 0);
  lần 2 `IDEMPOTENT OK`. Số 0 ghi production.
- Đối tác 46 · Sản phẩm 29 · Vật tư 2B 18 mã · Đơn 29 (+2 đơn AR tổng hợp EZ/Sam Ran) ·
  41 dòng đơn + 2 dòng AR · PO 20 · Chứng từ thu 41 / chi 39 · Chuyển quỹ 2.

## Đối chiếu tổng: file mới vs DB local (đồng, `measured`)

| Hạng mục                              | File mới                  | DB local                           | Chênh   | Kết luận                                                  |
| ------------------------------------- | ------------------------- | ---------------------------------- | ------- | --------------------------------------------------------- |
| Sổ T12 Thu                            | 2.379.008.945             | 2.379.008.945                      | 0       | PASS exact                                                |
| Sổ T12 Chi                            | 1.445.226.450             | 1.445.226.450                      | 0       | PASS exact                                                |
| Chuyển quỹ nội bộ                     | 58.000.000                | 58.000.000                         | 0       | PASS exact                                                |
| Đơn mở (gồm VAT + phí trục/khuôn)     | 3.003.008.030             | 3.003.075.602                      | +67.572 | PASS (làm tròn giá lẻ từng dòng; lớn nhất BBT +79.997)    |
| AR cuối kỳ                            | 115.869.744               | EZ 97.493.544 + Sam Ran 18.376.200 | 0       | PASS exact                                                |
| AP đã trả T12 (phân bổ PO mở kỳ)      | 1.292.533.012             | 1.292.533.012                      | 0       | PASS exact                                                |
| AP cuối kỳ                            | 3.154.265.653 (đã sửa F2) | 3.154.265.654                      | +1      | PASS (làm tròn VAT 1đ ở 1 PO)                             |
| AP Trang Tín cuối kỳ                  | 490.191.322               | 490.191.322                        | 0       | PASS exact theo File 4 — lệch #1 đã chốt, không trừ trùng |
| AP Tuệ Nhi cuối kỳ (gồm VAT phải trả) | 1.253.549.509             | 1.253.549.509                      | 0       | PASS exact — #2 đã chốt: +8.326.666 VAT bổ sung phải trả  |
| AP Kim Minh cuối kỳ                   | 969.347.248               | 969.347.248                        | 0       | PASS exact                                                |

## Đối chiếu: bộ 6 file mới vs workbook cũ (Step 1B/2) (`measured`)

| Hạng mục   | Workbook cũ            | 6 file mới                | Chênh        | Giải thích                                                                                                                                                                                                    |
| ---------- | ---------------------- | ------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đối tác    | 33                     | 46                        | +13          | File 1 thêm đối tác chỉ xuất hiện ở sổ T12/đơn (P&A→DS Cosmetic, Tiến Phát, Kiến Tâm, VÒI ACCESS, Băng Keo Toàn Cầu, Gado, IMEX, Duchi, Ốc Kiều, Huy Hoàng…)                                                  |
| Sản phẩm   | 21 (+2 AR)             | 29                        | +6           | File 2 gồm cả 2 mã AR (SP-00028/29) + tách NGCS theo Sếp chốt PA                                                                                                                                              |
| Đơn mở     | 24 đơn / 2.022.180.157 | 29 đơn / 3.003.008.030    | +980.827.873 | File 3 gồm cả đơn T10 (Pharma Asia 215tr, DS 888…) và phí trục/khuôn trong tổng; workbook cũ chỉ tính phần chưa giao theo cách phân loại cũ                                                                   |
| Sổ Thu     | 2.379.008.945          | 2.379.008.945             | 0            | Khớp tuyệt đối                                                                                                                                                                                                |
| Sổ Chi     | 1.445.155.624          | 1.445.226.450             | +70.826      | File 5 thắng: cước điện thoại bàn +826đ (80.826đ vs cũ 80.000đ), còn lại +70.000đ chưa phân loại (`guess`)                                                                                                    |
| AR cuối kỳ | 115.869.744            | 115.869.744               | 0            | EZ + Sam Ran khớp từng đồng; file mới thêm khóa DS Cosmetic 1.916.730.125 + Kova 250.000.000 (mở = đã thu T12 → cuối 0)                                                                                       |
| AP cuối kỳ | 3.385.750.653          | 3.154.265.653 (đã sửa F2) | −231.485.000 | Cầu nối lịch sử tới số File 4 như-viết 3.145.938.987: Trang Tín −250.000.000 là phân loại (không phải trừ trùng, #1 đã chốt sai) + Tuệ Nhi −8.326.666 (#2, đã xử lý VAT phải trả) + Anh Tùng +18.515.000 (#3) |

### Ba điểm lệch (Sếp đã chốt 2026-12-10, `measured` đối chiếu lại từ file)

1. **Trang Tín −250.000.000 — ĐÃ CHỐT, không trừ trùng**: dư đầu kỳ 676.851.430
   (146.973.330 + 529.878.100) + phát sinh T12 63.339.892 − đã trả 250.000.000 ngày
   05/12 (PC-2612-026, 1 dòng sổ) = cuối kỳ **490.191.322**. Cách hiểu dư đầu kỳ thật
   926.851.430 → cuối 740.191.322 là sai; không tạo PO điều chỉnh +250tr.
2. **Tuệ Nhi −8.326.666 — ĐÃ CHỐT VAT phải trả**: phát sinh T12 trong File 4 là
   104.083.320 chưa gồm VAT 8%, có hóa đơn VAT bổ sung **phải trả** → phải trả T12
   112.409.986. Cuối kỳ Tuệ Nhi = 1.441.139.523 + 112.409.986 − 300.000.000 =
   **1.253.549.509**; AP cuối kỳ đã sửa = **3.154.265.653**.
3. **Anh Tùng (Thanh Tùng) +18.515.000**: file mới có chủ nợ này (trả 66.745.000 trong T12);
   bản cũ ghi khoản chi này là "chi khác" chưa phân bổ. Đầu kỳ Anh Tùng là số dựng
   theo khoản đã trả (LOCK 3), không phải số dư có chứng từ đầu kỳ.

Các nhà cung cấp còn lại (Kim Minh, Thịnh Đạt, Bách Sinh, Linh Đại Thành, Sungdo) cuối kỳ khớp từng đồng.

## Ánh xạ suy luận trong bộ nạp (đã gắn cờ, không tự bịa số)

- NGCS “Xanh Lớn” trơ (SP-00006) → màu `sea_blue` (Đam mê) theo tiền lệ Step 2; “Xanh Dương” → `blue`.
- Điều khoản: Công nợ → `credit`, Trả trước → `prepaid`, Trả sau → `postpaid`.
- Loại NCC: màng in → `printed_film`, vật tư → `material`, in lụa → `silk`.
- Nhóm/phân loại chi vận hành suy từ diễn giải (lớn nhất vẫn là tổng Chi khớp File 5).
- PO gộp theo dòng File 4 (đầu kỳ 1 PO, phát sinh T12 1 PO) — ngày hóa đơn gốc không có trong file nên lấy 30/11 và 05/12.
- Ngày đặt hàng trong File 3 được hiểu là "Ngày giao hàng" thực chất là ngày đặt (theo chú thích File 3 của Sếp).

## Chưa làm / chưa kiểm chứng

- Chưa nạp D1 production (đúng rào: cần Sếp duyệt riêng).
- Vật tư 2B đã nạp 18 mã danh mục; NVL sinh từ PO là dòng riêng (NVL-00101…) để giữ tổng phải trả đúng từng đồng.
- Ảnh giao diện: `01-sales-desktop.png`, `02-order-bbt-desktop.png`, `03-ar-desktop.png`,
  `04-ap-desktop.png`, `05-cashbook-desktop.png`, `06-money-mobile-390.png` (cùng thư mục).
  Sau sửa F1/F2 (`measured` lần nạp lại): `07-ap-desktop-490m-fixed.png` thấy Tuệ Nhi
  1.253.549.509đ, Trang Tín 490.191.322đ, tổng phải trả 3.154.265.654đ;
  `08-ap-mobile-390-490m-fixed.png` (390px, mở dòng Tuệ Nhi) thấy tổng phải trả
  3.154.265.654đ. Kiểm tra console `/money`: 0 lỗi trang.
- Đơn Anh Khoa `DH-2611-014`: 4 phiếu File 5 gắn vào cùng đơn tổng 10.500.000đ,
  trong khi tổng đơn File 3 là 3.500.000đ (DB tính 3.500.010đ gồm 10đ làm tròn giá lẻ).
  Bộ nạp phân bổ tối đa tổng đơn trong DB (3.500.010đ: PT-2612-002 đủ 1.750.000đ,
  PT-2612-011 phân bổ 1.750.010đ), phần vượt 6.999.990đ để chưa phân bổ (tạm ứng
  khách) chờ Sếp xác nhận 4 địa điểm có phải 4 đơn còn thiếu không.
- Mã NV trong DB lệch File 3 (NV-00006..14 thay vì NV-00001..09) vì 5 mã đầu trùng nhân viên
  seed dev; tên + SĐT giữ nguyên File 3.
- **Lỗi app tìm thấy khi chụp (`measured`)**: `/sales` ở 390px crash ("Đã xảy ra sự cố",
  lặp vô hạn trong `fit-page.ts` `fitOnce`/`ResizeObserver` với dòng nhiều sản phẩm xếp chồng).
  Desktop và `/money` 390px bình thường. Chưa sửa trong PR này — cần job riêng.
