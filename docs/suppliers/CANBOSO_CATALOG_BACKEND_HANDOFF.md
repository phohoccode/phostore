# CanBoSo catalog — Gemini UI handoff

## Luồng đã thống nhất: giống SumiStore

Đồng bộ nguồn → sản phẩm tự xuất hiện trong danh sách cửa hàng → Admin chỉnh tên, mô tả, ảnh, giá bán → Admin bật bán khi đủ điều kiện.

**Không có bước nhập thủ công, không có nút “Nhập bản nháp”, không cần thêm tab nguồn hàng riêng để đưa sản phẩm vào cửa hàng.** Hướng dẫn cũ về import thủ công đã được thay thế bằng tài liệu này.

Sản phẩm mới được tạo trong `store_products` với ID thật, `isPublished=false`, `salePriceVnd=null`. Lần đồng bộ tiếp theo chỉ cập nhật dữ liệu nguồn (giá nhập, tồn kho, yêu cầu mua...), không ghi đè tên, mô tả, ảnh, giá bán, version hoặc trạng thái publish đã được Admin chỉnh.

CanBoSo vẫn dùng namespace offer riêng; không ghi vào bảng nguồn SumiStore. USD/VND thập phân không bị tự đổi thành giá bán VND. Các điều kiện mua/publish hiện có vẫn được kiểm tra ở backend.

## API qua Admin BFF

Tất cả đường dẫn bên dưới bắt đầu bằng `/api/admin`. Dùng `LiveAdminDataProvider`; session, Origin và CSRF do BFF xử lý.

| Mục đích                     | Method và đường dẫn                         | Query/body                                                                                 |
| ---------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Danh sách sản phẩm chung     | `GET /catalog/products`                     | `supplierId=sumistore\|canboso`, `page`, `limit`, `search`, `categoryId`, `status`, `sort` |
| Thống kê sản phẩm            | `GET /catalog/products/stats`               | `supplierId`, `search`, `categoryId`                                                       |
| Danh mục                     | `GET /catalog/categories`                   | `supplierId` tùy chọn; CanBoSo hiện trả `[]`                                               |
| Chi tiết sản phẩm            | `GET /catalog/products/:id`                 | ID sản phẩm trong cửa hàng                                                                 |
| Chỉnh sửa / bật bán          | `PATCH /catalog/products/:id`               | `version` và các trường chỉnh sửa như SumiStore                                            |
| Đồng bộ theo nhà cung cấp    | `POST /catalog/suppliers/:supplierId/sync`  | `{}`                                                                                       |
| Trạng thái theo nhà cung cấp | `GET /catalog/suppliers/:supplierId/health` | Không query                                                                                |

`GET /catalog/offers` vẫn là API đọc dữ liệu nguồn để chẩn đoán nếu cần. Không dùng làm bước bắt buộc trước khi chỉnh/bán sản phẩm. Endpoint và method import thủ công đã được gỡ bỏ.

## Yêu cầu Gemini sửa UI

1. Giữ một bảng sản phẩm chung như SumiStore. Bộ lọc “Tất cả / SumiStore / CanBoSo” gửi `supplierId` lên server; không lọc chỉ trang hiện tại bằng React.
2. Đồng bộ trạng thái bộ lọc vào URL. Đổi supplier reset page về 1 và clear category không phù hợp. Query key và request phải cùng chứa supplier, search, category, status, sort, page, limit.
3. Stats gửi cùng `supplierId`, `search`, `categoryId`; stats là facet theo phạm vi này, không nhận `status`.
4. Nút đồng bộ gọi `syncCatalogSupplier(supplierId)`. Khi chọn “Tất cả”, thực hiện theo từng supplier và hiển thị kết quả/lỗi riêng. Không gửi ID CanBoSo vào legacy `/catalog/sync-runs` của SumiStore.
5. SumiStore trả `mode='RUN'`: polling run ID đến khi xong rồi refetch sản phẩm/stats. CanBoSo trả `mode='SNAPSHOT'`: đồng bộ đã xong, refetch sản phẩm/stats ngay. Không polling run ID cho CanBoSo.
6. Dùng lại drawer/editor hiện tại cho cả hai nhà cung cấp: chỉnh nội dung, ảnh, giá bán rồi bật bán. Hiển thị badge supplier và các warnings từ backend.
7. `effectiveSellable=false` là bình thường với sản phẩm chưa publish. Không dùng riêng giá trị này để khóa vĩnh viễn nút bật bán. Dùng versioned PATCH và giải thích `PUBLISH_VALIDATION_FAILED`/`reasonCodes` khi backend từ chối.
8. Supplier health dùng `configured`, `freshness`, `fetchedAt`, `lastAttemptAt`, `refreshAvailableAt`, `errorCode`; phân biệt chưa cấu hình, chưa đồng bộ, dữ liệu cũ và cooldown. Stock `null` là chưa biết, không phải 0.
9. Abort request cũ khi đổi filter, tránh phản hồi cũ ghi đè supplier mới và tránh gọi trùng. Không tự refresh supplier khi render danh sách.
10. Không thêm nút import, trạng thái “chưa nhập” hoặc yêu cầu chuyển qua tab nguồn hàng. Sau sync sản phẩm đã có trong danh sách để chỉnh sửa.

## Triển khai và kiểm tra

Áp dụng tuần tự migrations đến `0052_canboso_catalog_drafts.sql`, sau đó `0053_canboso_auto_catalog.sql` trước khi triển khai backend mới. Migration 0053 đưa các offer CanBoSo đã có snapshot nhưng chưa có sản phẩm vào catalog, mặc định chưa bán và chưa có giá bán. Không thay đổi sản phẩm đã chỉnh hoặc bật bất kỳ purchase control nào. API không tự chạy migration.

Kiểm tra UI: sync CanBoSo → sản phẩm xuất hiện ngay trong bảng chung → sửa tên/ảnh/giá → sync lại → giữ nguyên chỉnh sửa và không nhân đôi sản phẩm. Kiểm tra lọc supplier/phân trang/stats, trạng thái stock 0/null và lỗi cấu hình/cooldown.
