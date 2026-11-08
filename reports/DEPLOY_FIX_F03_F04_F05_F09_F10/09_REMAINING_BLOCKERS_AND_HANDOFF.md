# Blocker còn lại và ranh giới kết luận

Nguồn baseline: [audit trước](../DEPLOY_READINESS_AUDIT_2026-11-08/07_BLOCKERS_AND_REMEDIATION_PLAN.md), được đối chiếu trực tiếp source hiện tại. Task này chỉ xử lý F03/F04/F05/F09/F10 và các lỗi deployment integration cần thiết để acceptance chạy đúng.

| ID | Trạng thái ngoài phạm vi | Owner / bằng chứng cần để đóng |
|---|---|---|
| F01 | OPEN: Telegram digital-goods/channel policy và runtime enforcement chưa được sửa | Product/Operator/Codex: chốt channel hợp lệ, guard có test, đối chiếu chính sách Stars chính thức trước mở bán |
| F02 | OPEN: WEBSITE paid → numeric Telegram ownership/fulfillment chưa có đường hợp lệ | Codex/Product: bind ownership trước thu tiền hoặc fail-closed checkout, regression signed capture → owned delivery; không bỏ guard hiện tại |
| F06 | BLOCKED capability: API factory chưa có TrustedRefundVerifier mặc định; REFUNDED bị chặn đúng | Provider/Codex: adapter evidence độc lập, amount/account/revision/locked revalidation; proof thực có phê duyệt |
| F07 | UNVERIFIED/UNSUPPORTED supplier historical lookup/no-debit/idempotency contract | Supplier/Codex: official lookup contract + grounded evidence, giữ unknown không re-POST |
| F08 | OPEN: dependency audit trước có critical/high chưa xử lý trong scope | Codex/security: patch/triage từng advisory, browser/Auth/BFF regression + image scan đúng release |
| A01 | ACCESS_REQUIRED: VPS, TLS, production DB/schema/grants, backup/restore, monitoring/24h soak | Operator: readonly manifest và rehearsal vận hành; local Docker không thay thế production evidence |
| A02 | NOT_RUN: real payOS merchant/webhook, supplier debit, independent refund proof, private Telegram ZIP | Operator/Provider: approval riêng cho giao dịch giới hạn, đối chiếu từng bước |
| F11 | UI mobile audit baseline còn lỗi Dashboard/drawer; không redesign trong task backend | Gemini: targeted visual fix và browser regression riêng |
| F12 | Release provenance còn công việc UI có sẵn chưa commit; base image tags chưa pin digest toàn bộ | Operator/Gemini/Codex: chốt code UI, clean checkout build, review image digest và dependency security |
| F13 | Legacy informational payment notice có ambiguity riêng | Codex: durable ACK/UNKNOWN policy; không đánh đồng với ZIP no-resend đã giữ |

**ENABLE_LIVE_SALES = NO_GO.** Khách yêu cầu refund khác tiền đã hoàn; Bot chỉ đọc local supplier outcome khi lookup chưa supported. Nhiệm vụ không sửa payment state machine, không triển khai provider refund và không thu tiền WEBSITE để test một đường fulfillment đang chặn.

## Điều kiện operator còn phải thực hiện cho năm finding

- Provision token/callback/current+historical keys đúng secret store; kiểm tra DB session advisory lock qua connection mode phù hợp.
- Đánh giá catalog schedule và backlog trước bật supplier consent/purchase; một Bot replica mỗi token. Không tự bật lại phiên root dev LIVE đã được phát hiện và dừng trong đợt sửa này.
- Chứng minh production migrations/TLS/role, backup + key restore, resource/monitoring và rollout/rollback. Các điều kiện đó là ACCESS_REQUIRED, không bị đổi thành PASS nhờ suite cô lập.
- Duyệt staging bằng exact commit/image sau khi công việc UI có sẵn được chốt. Không push/deploy trong task này; commit local theo chỉ thị trực tiếp của user khác với cấm tự commit trong attachment.

## Sự cố harness và giới hạn an toàn cần lưu lại

Lượt đầu của test keyring tạo supplier client trước khi gắn global interceptor. Client đã giữ fetch gốc, nên có thể đã gửi request tới endpoint thật bằng chuỗi **test credential không hợp lệ**. Lượt đó không được dùng làm acceptance. Không có real secret được truyền và không có bằng chứng supplier purchase/money movement thành công; không tuyên bố “zero external attempt” cho toàn bộ phiên. Harness đã được sửa truyền fetch interceptor trực tiếp; Docker acceptance còn dùng network internal và HTTPS adapters, không có provider egress.

Một phiên root dev có sẵn của repo đang chạy API/Bot/Worker với `.env` LIVE đã được phát hiện trong lúc làm. Đã xác minh đúng cây process theo command/path rồi dừng để tránh hot reload gây I/O thật; không sửa `.env` và không bật lại. Không thể chứng nhận các side effect của phiên dev có sẵn bằng log test cô lập; vì vậy không gộp nó vào bộ đếm zero-LIVE của acceptance.
