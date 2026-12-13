## Bằng chứng (cho người không đọc code)

- Điều kiện đúng đã chốt với Huy (từ brief):
- Loại: bug-fix | feature | perf | refactor | docs | ci | investigation
- Bằng chứng: URL/artifact path/ảnh + lệnh và exit code. Dán ảnh trước/sau trực tiếp vào mô tả PR (`user-attachments`) hoặc link artifact cùng repo + head SHA; không commit ảnh/PDF/binary vào `docs/proof/` (chỉ `.md`/`.txt`). Self-report không đủ. `.audit/` là thư mục tạm local, không phải bằng chứng PR duy nhất.
- Repro trước: (chỉ bug-fix) lệnh và kết quả fail
- Sau: (chỉ bug-fix) cùng lệnh và kết quả pass
- Số đo: (chỉ perf) trước → sau, cùng harness
- Pin: (chỉ refactor) hành vi được giữ nguyên
- Trước/Sau: (chỉ khi đổi tương tác) ảnh trước và sau
- No-doc: (chỉ khi đổi src/|api/|app/ mà không chạm docs) lý do vì sao không cần cập nhật docs/business/, feature-map (`.agents/skills/verify-baobivanphat-v3/features/`), hoặc docs/BACKLOG.md

## Tương tác

- [ ] PR này đổi màn hình hoặc hành vi người dùng → đã có ảnh trước/sau, và thêm nhãn `ui-reviewed` sau khi Huy xem.
- [ ] PR này không đổi tương tác.
