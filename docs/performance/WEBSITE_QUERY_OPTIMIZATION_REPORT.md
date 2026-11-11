# Website query optimization report

## Changes

* `FulfillmentReadRepository.list`: nhận search chuẩn hóa; lọc public code/title/supplier ref bằng parameterized SQL; trả window count cùng result set. DTO vẫn hash/redact supplier reference.
* `PaymentEngine.list`: window count thay COUNT query thứ hai; status/search/projection/order giữ nguyên.
* `AdminReadRepository.listCustomers`: window count sau GROUP BY; owner audit, masking và exact UUID detail giữ nguyên.

| Hot read | Trước | Sau | Evidence |
|---|---:|---:|---|
| Fulfillment list/search | 2 queries | 1 | repository query-count test + benchmark |
| Payment list | 2 queries | 1 | payment suite + benchmark |
| Customer list | 2 queries | 1 | API read suite + benchmark |

Local p95-after nằm trong evidence; latency-before không có phép đo độc lập nên không bịa số ms.

Không có migration/index mới. `DATABASE_URL` canonical, production TLS CA verification, pool limits và timeout giữ nguyên; không thêm `LOCAL_DATABASE_URL`, không cache payment/stock/auth. Search không nối chuỗi người dùng vào SQL. Chưa chạy EXPLAIN production vì không có quyền; đánh giá index/trigram chỉ sau khi có plan/cardinality và write-cost thực tế.
