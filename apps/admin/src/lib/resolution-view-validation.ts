export function isValidSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value.trim());
}

/** Chuyển Buffer nhị phân sang chuỗi hex 64 ký tự chữ thường. */
export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Tính SHA-256 cục bộ trên trình duyệt (file/dữ liệu chỉ đọc tại chỗ, không gửi lên máy chủ). */
export async function computeSha256HexFromBytes(data: BufferSource): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ Web Crypto SHA-256.');
  }
  const digest = await subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

/** Tính SHA-256 cục bộ từ chuỗi văn bản UTF-8. */
export async function computeSha256HexFromText(text: string): Promise<string> {
  return computeSha256HexFromBytes(new TextEncoder().encode(text));
}

export function hasSafeOperatorText(value: string): boolean {
  if (/[<>]/.test(value)) return false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return false;
  }
  return true;
}

export function validateReconcileInput(input: {
  reason: string;
  reference: string;
  hash: string;
}): string | null {
  const reason = input.reason.trim();
  const reference = input.reference.trim();
  const hash = input.hash.trim();

  if (reason.length < 3 || reason.length > 500) {
    return 'Ghi chú kết quả/bước tiếp theo phải từ 3 đến 500 ký tự.';
  }
  if (!hasSafeOperatorText(reason) || !hasSafeOperatorText(reference)) {
    return 'Không nhập ký tự điều khiển hoặc thẻ < > vào trường đối soát.';
  }
  if (!reference || reference.length > 160) {
    return 'Vui lòng nhập mã hồ sơ/chứng từ đã che thông tin nhạy cảm (tối đa 160 ký tự).';
  }
  if (!isValidSha256Hex(hash)) {
    return 'Mã băm chứng từ phải là chuỗi SHA-256 gồm đúng 64 ký tự hex (0-9, a-f).';
  }
  return null;
}

export function validateRejectReason(reasonRaw: string): string | null {
  const reason = reasonRaw.trim();
  if (reason.length < 3 || reason.length > 500) {
    return 'Lý do từ chối gửi khách hàng phải từ 3 đến 500 ký tự.';
  }
  if (!hasSafeOperatorText(reason)) {
    return 'Lý do từ chối không được chứa ký tự < > hoặc ký tự điều khiển.';
  }
  return null;
}

export function validateManualRefundInput(input: {
  amountVndRaw: string;
  expectedAmountVnd: number | null;
  reference: string;
  hash: string;
  transferredAt: string;
  reason: string;
  confirmedTransferred: boolean;
}): string | null {
  const amount = Number(input.amountVndRaw);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return 'Số tiền đã chuyển phải là số nguyên dương (VND).';
  }
  if (input.expectedAmountVnd != null && amount !== input.expectedAmountVnd) {
    return `Số tiền đã chuyển phải khớp chính xác số tiền thanh toán đã xác minh (${input.expectedAmountVnd.toLocaleString('vi-VN')} ₫). Không hỗ trợ hoàn một phần.`;
  }
  if (!input.transferredAt) {
    return 'Vui lòng chọn thời điểm đã chuyển khoản.';
  }
  const transferredMs = Date.parse(input.transferredAt);
  if (!Number.isFinite(transferredMs)) {
    return 'Thời điểm chuyển khoản không hợp lệ.';
  }
  if (transferredMs > Date.now()) {
    return 'Thời điểm chuyển khoản không được nằm trong tương lai.';
  }
  const reference = input.reference.trim();
  if (!reference || reference.length > 160 || !hasSafeOperatorText(reference)) {
    return 'Mã tham chiếu ngân hàng không hợp lệ hoặc vượt quá 160 ký tự.';
  }
  if (!isValidSha256Hex(input.hash)) {
    return 'Mã băm chứng từ phải là chuỗi SHA-256 gồm đúng 64 ký tự hex (0-9, a-f).';
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500 || !hasSafeOperatorText(reason)) {
    return 'Ghi chú chứng từ đối soát phải từ 3 đến 500 ký tự và không chứa ký tự < >.';
  }
  if (!input.confirmedTransferred) {
    return 'Cần tích chọn xác nhận tiền đã chuyển thực tế qua ngân hàng.';
  }
  return null;
}
