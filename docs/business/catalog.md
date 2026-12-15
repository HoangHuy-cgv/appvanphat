# Business: Product Catalog & Dual-Entry Taxonomy

## 1. Hai dòng sản phẩm cốt lõi

### Dòng 1: Túi dập có sẵn (In-stock Spout Pouch / Túi NGCS)

- **Đặc điểm:** Hàng có sẵn trong kho xưởng, phục vụ nhu cầu giao ngay và đơn hàng số lượng vừa/nhỏ.
- **Quy cách cố định:**
  - Kiểu dáng: Túi đáy đứng (`stand_up_pouch`).
  - Dung tích/Kích cỡ: 1 Lít, 2 Lít, 3 Lít (và các phôi màu có sẵn: Đỏ, Đen, Vàng, Hồng, Tím, Xanh Dương, Xanh Biển, Trắng, Bạc).
  - Phụ kiện gia công tùy biến:
    - Vòi 10 mm gắn giữa (`spout_10_center`).
    - Vòi 16 mm gắn góc 45 độ (`spout_16_corner`).
    - Vòi 22 mm (`spout_22`).
    - Dập quai xách nhựa (`fit_handle`).
    - In lụa thương hiệu riêng của khách lên phôi túi có sẵn.

### Dòng 2: Túi đặt riêng & Cuộn màng tự động (Custom Laminated Pouches & Rolls)

- **Đặc điểm:** Sản xuất may đo theo thiết kế thương hiệu của khách hàng, in trục ống đồng từ 1 - 8 màu.
- **Kiểu dáng chế tạo:**
  - Túi đáy đứng (`stand_up_pouch`).
  - Túi 8 cạnh đáy phẳng (`flat_bottom_pouch`).
  - Túi 3 biên (`three_side_seal`).
  - Túi 4 biên / xếp hông (`side_gusset` / `quad_seal`).
  - Cuộn màng đóng gói tự động (`laminated_roll`).
- **Cấu trúc màng ghép phổ biến:**
  - `BOPP/PE`, `BOPP/MPET/PE`, `PET/AL/PE`, `PA/PE` (hút chân không).

### Dòng 3: Túi màng đơn (Single-film Pouches / Túi nilon, hột xoài, quai ép)

- **Đặc điểm:** Hàng sản xuất theo kg, phục vụ đóng gói bán lẻ, chợ, thời trang.
- **Chất liệu chuẩn ngành (chọn 1 duy nhất):**
  - `HD`, `PP`, `PE`, `OPP`, `HDPE` (mặc định khởi tạo: `PE`).
- **Kiểu túi:** Túi quai xách hai quai (`t_shirt_bag`), túi đục lỗ hột xoài (`die_cut_handle`), túi lưng giữa (`pillow_bag`).
- **Phụ kiện & Đóng gói:** Miệng hở (`open`), băng keo dán (`adhesive_tape`), rãnh xé (`tear_notch`), gấp mép (`fold_over_header`).

---

## 2. Mô hình phân loại Hai lối vào (Dual-Entry Taxonomy)

### Lối vào 1: Phân loại theo Ứng Dụng (Application-First)

1. **Nước giặt, Nước xả & Hóa mỹ phẩm:** Túi nước giặt có sẵn kèm vòi góc/vòi giữa, túi can 2L-3L chịu rơi va đập.
2. **Gạo & Nông sản:** Túi gạo 1kg, 2kg, 5kg có quai xách, túi hút chân không chống ẩm mốc.
3. **Thực phẩm & Bánh kẹo:** Túi zipper đáy đứng, túi 8 cạnh, màng ghép an toàn thực phẩm.
4. **Cà phê & Trà:** Túi van 1 chiều, túi nhôm cản sáng và giữ mùi tuyệt đối.
5. **Cuộn màng đóng gói tự động:** Dành cho các nhà máy có dây chuyền đóng gói công nghiệp tự động.

### Lối vào 2: Phân loại theo Quy Cách Kỹ Thuật (Spec-First)

- Kiểu dáng: Đáy đứng, 8 cạnh, 3 biên, Xếp hông, Cuộn màng.
- Phụ kiện: Vòi chiết rót, Khóa zipper, Quai xách, Rãnh xé.
- Hình thức: Có sẵn giao ngay vs. Đặt in ống đồng theo yêu cầu.

---

## 3. Ma trận tương thích & mặc định quy cách túi (Option A, đã chốt)

Một túi là 5 trường (style, seal, closure, features, group). Huy chốt ma trận này ngày
2026-11-26; màn hình `Xin giá` ép đúng ma trận này, model từ chối tổ hợp trái nhóm/kiểu,
và không màn hình nào tự chế thêm tổ hợp. Nhãn Việt Nam của mọi mã lấy từ
[glossary.md §5, §6, §30](glossary.md).

### 4.1 Túi màng ghép (`laminated_pouch`) — 2 hàng chip: `Kiểu túi` + `Kiểu miệng`

Hàng `Kiểu túi` có 6 chip: `Túi đáy đứng` (`stand_up_pouch`), `Túi 3 biên`
(`three_side_seal`), `Túi xếp hông hàn lưng` (`side_gusset`), `Túi xếp hông 4 cạnh (4 biên)`
(`quad_seal`), `Túi 8 cạnh` (`flat_bottom_pouch`), `Túi lưng giữa` (`pillow_bag`).
`Zipper` và `Zipper kéo` gộp thành một kiểu miệng `Zipper` duy nhất trên `Xin giá`.

| `Kiểu túi`          | `Kiểu miệng` được chọn                         | Mặc định `seal_type` | Mặc định `handle_type`                       | Mặc định `features` |
| :------------------ | :--------------------------------------------- | :------------------- | :------------------------------------------- | :------------------ |
| `stand_up_pouch`    | `Miệng hở`, `Zipper`, `Vòi 10 mm`, `Vòi 16 mm` | `none`               | `fit_handle` khi `Vòi 16 mm`, còn lại `none` | `[]`                |
| `three_side_seal`   | `Miệng hở`, `Zipper`                           | `none`               | `none`                                       | `[]`                |
| `side_gusset`       | `Miệng hở`, `Zipper`                           | `back_center`        | `none`                                       | `[]`                |
| `quad_seal`         | `Miệng hở`, `Zipper`                           | `none`               | `none`                                       | `[]`                |
| `flat_bottom_pouch` | `Miệng hở`, `Zipper`                           | `none`               | `none`                                       | `[]`                |
| `pillow_bag`        | `Miệng hở`, `Zipper`                           | `back_center`        | `none`                                       | `[]`                |

`Vòi 10 mm` gắn giữa (`spout = spout_10_center`), `Vòi 16 mm` gắn góc 45 độ
(`spout = spout_16_corner`); không bán vòi 22 mm trên `Xin giá`. `Xin giá` ẩn các hàng
chọn tay `Hàn lưng`, `Quai`, `Phụ kiện` và tự suy mặc định theo bảng trên.

### 4.2 Túi màng đơn (`single_film_pouch`) — 1 hàng chip `Kiểu túi`, không có hàng `Kiểu miệng`

| `Kiểu túi`                            | Mặc định `closure` | Mặc định `seal_type` | Mặc định `handle_type` | Mặc định `features` |
| :------------------------------------ | :----------------- | :------------------- | :--------------------- | :------------------ |
| `Túi quai thỏ` (`t_shirt_bag`)        | `open`             | `none`               | `none`                 | `[]`                |
| `Túi hột xoài` (`die_cut_handle`)     | `open`             | `none`               | `none`                 | `[]`                |
| `Túi dán miệng` (`adhesive_tape_bag`) | `adhesive_tape`    | `none`               | `none`                 | `[]`                |
| `Túi miệng bằng` (`flat_open_bag`)    | `open`             | `none`               | `none`                 | `[]`                |

`pillow_bag` không thuộc `single_film_pouch`. `Miệng zipper` trên `Túi miệng bằng` là
chip ngoại lệ (`closure` chuyển sang `zipper`).

### 4.3 Chip ngoại lệ (`Chip ngoại lệ`) trên `Ghi chú` — theo từng cặp đã chọn

- `stand_up_pouch` + `Vòi 16 mm`: `Đổi sang Không quai`, `Đổi sang Quai hông`.
- `stand_up_pouch` + `Vòi 10 mm`: `Thêm Dập quai`.
- `stand_up_pouch` + `Miệng hở`/`Zipper`: `Đục Quai hông`, `Đục lỗ treo`.
- `three_side_seal`: `Có Dán tem`, `Đục lỗ treo`, `Rãnh xé`.
- `side_gusset`: `Có Dán tem`, `Van 1 chiều (cà phê)`, `Hàn lưng lệch`.
- `quad_seal`: `Van 1 chiều (cà phê)`.
- `flat_bottom_pouch`: `Van 1 chiều (cà phê)`, `Nẹp thiếc`.
- `pillow_bag`: `Hàn lưng lệch`, `Đục lỗ treo`, `Rãnh xé`.
- `t_shirt_bag`: `Xếp hông sâu`.
- `die_cut_handle`: `Xếp hông đáy đứng`.
- `adhesive_tape_bag`: `Ép đầu gập`, `Đục lỗ treo`, `Đục lỗ thông hơi`.
- `flat_open_bag`: `Miệng zipper`, `Xếp hông màng ống`.

---

## 5. Quy tắc tên dùng chung (`name` ngắn nội bộ, `full_name` đầy đủ chứng từ)

- Áp dụng cho **cả 3 danh mục**: Đối tác (khách hàng/nhà cung cấp), Sản phẩm và Nguyên vật liệu. Mỗi bản ghi có **tên ngắn `name`** và **tên đầy đủ `full_name`** là 2 cột/2 trường trong danh mục (sửa được trong form tạo/sửa; panel chỉ đọc **ẩn** `full_name`). Không có cột `short_name` riêng (xem [glossary.md §26](glossary.md)).
- **Bắt buộc cả 2 trường:** người dùng phải điền cả `name` và `full_name` khi tạo/sửa; không được để trống trường nào. Parser từ chối `name` trống (`invalid_name`) và `full_name` trống (`invalid_full_name` với Đối tác; `invalid_name` với Sản phẩm/Nguyên vật liệu). Không tự điền `name` từ `full_name` khi tạo/sửa.
- **Mọi màn hình UI** (bảng, drawer, picker, card, tiêu đề, chi tiết chỉ đọc) và **mọi file CSV xuất từ nút xuất CSV** (file nội bộ gọn) chỉ dùng **tên ngắn live** `name`; không hiển thị/ghi `full_name`. Đổi tên ngắn trong danh mục cập nhật ngay các màn hình nghiệp vụ (đơn hàng, báo giá, lệnh SX, mua hàng, in lụa, giao hàng, kho, tiền). Bản ghi cũ chưa migrate có `name` trống được đọc theo fallback phòng vệ `name || full_name` cho tới khi rà soát dữ liệu thật với Sếp.
- **Mọi file PDF chứng từ ngoài** (báo giá, đơn đặt hàng, hợp đồng, thông báo thanh toán, phiếu xuất kho, đơn mua hàng, phiếu giao hàng gia công, phiếu nhập kho, biên bản đối chiếu công nợ) dùng **tên đầy đủ** `full_name` cho Đối tác, Sản phẩm và Nguyên vật liệu; nếu bản ghi cũ chưa có `full_name` thì tạm lấy `name`.
- Lệnh sản xuất (`orderSheetPdfSpec("production", …)`) là phiếu nội bộ xưởng, không phải chứng từ ngoài (xem [print.md §2](print.md)).
- **Nhóm đại trà (`tui_ngcs`, `single_film_pouch`)**: tên sản phẩm KHÔNG chứa thương hiệu; thương hiệu nằm ở cấp đơn hàng (`Thương hiệu` duy nhất mỗi đơn/báo giá). Ví dụ `tui_ngcs`: `NGCS Đỏ Lớn 3.5kg` có ngắn và đầy đủ giống nhau (người dùng điền cả 2 trường cùng giá trị, không được để trống).
- **Nhóm đặt riêng (`laminated_pouch`, `laminated_roll`)**: thương hiệu nằm tự nhiên trong tên sản phẩm, không bao giờ ép dạng `Tên - Brand` (form/báo giá không tự nối hay tự cắt hậu tố). Ví dụ đầy đủ `Túi Nước Giặt Minh Râu Tím 3.2kg`, ngắn `Minh Râu Tím 3.2kg`. Báo giá đặt riêng vẫn bắt buộc `Thương hiệu` và tên phải chứa thương hiệu đó (`400 invalid_spec` / `missing_brand` nếu thiếu).
- **Dụng cụ in**: chỉ 2 loại — **Trục in** (in trục `rotogravure`, tính theo số cây trục) và **Khuôn in** (in không trục `offset`, phí một lần `Phí khuôn in`).
