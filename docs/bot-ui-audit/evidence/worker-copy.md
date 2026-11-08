# Actual worker presenter output

Synthetic fixtures; credentials and file contents excluded except explicit test-only plain text examples. Not a Telegram client screenshot.

## 35_delivery_test

~~~text
🧪 TEST — Nội dung tổng hợp, không phải tài khoản thật
Đơn: SSUIQA01
Gói Việt 😀

1. user-a|test-value
2. user-b|test-value

Giữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 35_delivery_live

~~~text
Đơn: SSUIQA01
Gói Việt 😀

1. user-a|test-value
2. user-b|test-value

Giữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 35_delivery_parts_0

~~~text
Đơn: SSUIQA01
Gói Việt 😀
Số lượng: 2

1/2. user-a|test-value
2/2. user-b|test-value

Giữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 36_file_TXT_0

~~~text
Đơn: SSUIQA01
Gói Việt 😀
Sản phẩm: 1/1
Sản phẩm nằm trong file TXT đính kèm. Giữ riêng file này.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 36_file_JSON_0

~~~text
Đơn: SSUIQA01
Gói Việt 😀
Sản phẩm: 1/1
Sản phẩm nằm trong file JSON đính kèm. Giữ riêng file này.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 37_zip_0

~~~text
📦 Thông tin đơn hàng

Sản phẩm: Gói Việt 😀
Mã đơn: SSUIQA01
Số lượng: 2
Đã thanh toán: 50.000 ₫
Tạo đơn: 08/11/2026 12:00 (giờ Việt Nam)

Mô tả sản phẩm
Mô tả thật từ snapshot <nguyên văn>

Hướng dẫn sử dụng
Hướng dẫn theo sản phẩm

Bảo hành / lưu ý
Điều kiện theo sản phẩm

📎 Tài khoản / key nằm trong tệp ZIP gửi tiếp theo. Giữ riêng tệp này; dùng /support kèm mã đơn nếu cần hỗ trợ.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 37_zip_1

~~~text
📦 Tệp tài khoản / key của đơn SSUIQA01 · 2 sản phẩm. Chỉ sử dụng cho tài khoản của bạn.
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ]
]
~~~

## 38_recovery_OUT_OF_STOCK

~~~text
⚠️ Đơn hàng đang chờ xử lý

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Nhà cung cấp hiện hết hàng. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "refundrequest:SSUIQA01",
      "text": "💸 Gửi yêu cầu hoàn tiền"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_SUPPLIER_CONFIRMED_OUT_OF_STOCK

~~~text
⚠️ Đơn hàng đang chờ xử lý

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Nhà cung cấp hiện hết hàng. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "refundrequest:SSUIQA01",
      "text": "💸 Gửi yêu cầu hoàn tiền"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_INSUFFICIENT_QTY

~~~text
⚠️ Đơn hàng đang chờ xử lý

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Nhà cung cấp hiện hết hàng. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "refundrequest:SSUIQA01",
      "text": "💸 Gửi yêu cầu hoàn tiền"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_PURCHASE_UNKNOWN

~~~text
⚠️ Đơn hàng đang chờ xử lý

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Nhà cung cấp chưa xác nhận khả năng cung cấp. Đơn hàng đã thanh toán nhưng chưa giao; kết quả mua hàng chưa được xác minh. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "refundrequest:SSUIQA01",
      "text": "💸 Gửi yêu cầu hoàn tiền"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_REFUND_REQUESTED

~~~text
💸 Đã tiếp nhận yêu cầu hoàn tiền

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Cửa hàng đã ghi nhận yêu cầu và sẽ kiểm tra tình trạng đơn. Đây chưa phải là xác nhận đã hoàn tiền.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_REFUND_REVIEW

~~~text
💸 Cập nhật yêu cầu hoàn tiền

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Cửa hàng đang xem xét yêu cầu hoàn tiền. Chưa xác nhận tiền đã hoàn lại.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_REFUND_PENDING_CONFIRMATION

~~~text
💸 Cập nhật yêu cầu hoàn tiền

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Khoản hoàn đang chờ xác minh. Chưa xác nhận hoàn tiền thành công.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~

## 38_recovery_REFUND_REJECTED

~~~text
💸 Cập nhật yêu cầu hoàn tiền

Mã đơn: SSUIQA01
Sản phẩm: Gói Việt 😀
Trạng thái thanh toán: Đã thanh toán

Yêu cầu hoàn tiền chưa được chấp thuận. Vui lòng liên hệ hỗ trợ để được giải thích.

Bạn không cần thanh toán thêm.
Telegram: @phohoccode Email: phodev.test@gmail.com
~~~

~~~json
[
  [
    {
      "copy_text": {
        "text": "SSUIQA01"
      },
      "text": "📋 Sao chép mã đơn"
    }
  ],
  [
    {
      "callback_data": "ordercheck:SSUIQA01",
      "text": "🔎 Kiểm tra trạng thái"
    }
  ],
  [
    {
      "callback_data": "orderopen:SSUIQA01",
      "text": "📄 Mở đơn"
    }
  ],
  [
    {
      "callback_data": "support",
      "text": "💬 Hỗ trợ"
    }
  ]
]
~~~
