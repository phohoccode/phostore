'use client';

import React, { useRef, useState } from 'react';
import { Hash, Upload } from 'lucide-react';
import {
  computeSha256HexFromBytes,
  computeSha256HexFromText,
  isValidSha256Hex,
} from '@/lib/resolution-view';

export interface Sha256EvidenceInputProps {
  label: string;
  value: string;
  onChange: (nextHash: string) => void;
  disabled?: boolean;
  canGenerateFromFields: boolean;
  emptyFieldsHint: string;
  onBuildTextPayload: () => string;
}

const MAX_EVIDENCE_HASH_FILE_BYTES = 50 * 1024 * 1024;

export function Sha256EvidenceInput({
  label,
  value,
  onChange,
  disabled = false,
  canGenerateFromFields,
  emptyFieldsHint,
  onBuildTextPayload,
}: Sha256EvidenceInputProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [helperNote, setHelperNote] = useState<string | null>(null);
  const [helperError, setHelperError] = useState<string | null>(null);
  const [isHashing, setIsHashing] = useState(false);

  const trimmed = value.trim();
  const validHex = isValidSha256Hex(trimmed);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setHelperError(null);
    setHelperNote(null);

    if (file.size > MAX_EVIDENCE_HASH_FILE_BYTES) {
      setHelperError('Tệp vượt quá 50 MB. Hãy chọn ảnh chụp màn hình hoặc biên lai nhỏ hơn.');
      return;
    }

    setIsHashing(true);
    try {
      const digest = await computeSha256HexFromBytes(await file.arrayBuffer());
      onChange(digest);
      setHelperNote(`Đã tính SHA-256 cục bộ từ tệp "${file.name}" (tệp không tải lên máy chủ).`);
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : 'Không thể tính SHA-256 từ tệp này.');
    } finally {
      setIsHashing(false);
    }
  };

  const handleGenerateFromText = async () => {
    setHelperError(null);
    setHelperNote(null);
    if (!canGenerateFromFields) {
      setHelperError(emptyFieldsHint);
      return;
    }
    setIsHashing(true);
    try {
      onChange(await computeSha256HexFromText(onBuildTextPayload()));
      setHelperNote('Đã tạo SHA-256 cục bộ từ mã hồ sơ và ghi chú đối soát đã nhập.');
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : 'Không thể tạo mã SHA-256.');
    } finally {
      setIsHashing(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 space-y-1">
        <span>{label}</span>
        <input
          type="text"
          required
          pattern="[a-fA-F0-9]{64}"
          disabled={disabled || isHashing}
          value={value}
          onChange={(e) => {
            setHelperNote(null);
            setHelperError(null);
            onChange(e.target.value);
          }}
          placeholder="Chọn file bên dưới để tự điền hoặc dán chuỗi 64 ký tự hex"
          className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs font-normal text-slate-900 dark:text-slate-100 focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
      </label>
      <div className="flex items-center justify-between text-[10px]">
        <span className={validHex ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-400 dark:text-slate-500'}>
          Độ dài: {trimmed.length} / 64 ký tự {validHex ? '• Hợp lệ' : ''}
        </span>
      </div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 p-2.5 space-y-2">
        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
          Chứng từ được băm <strong>SHA-256 ngay trên trình duyệt</strong> để đối chiếu toàn vẹn
          (ảnh chụp/biên lai gốc <strong>không gửi</strong> lên máy chủ). Chọn ảnh chụp màn hình
          biên lai/cổng SumiStore, hoặc tạo nhanh từ nội dung đã nhập bên trên:
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf,.txt,.log,.json,.csv"
          onChange={handleFileChange}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled || isHashing}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
            <span>Chọn ảnh / PDF tính SHA-256</span>
          </button>
          <button
            type="button"
            disabled={disabled || isHashing}
            onClick={() => void handleGenerateFromText()}
            className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Hash className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>Tạo từ nội dung đã nhập</span>
          </button>
        </div>
        {helperNote && <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium leading-snug">{helperNote}</p>}
        {helperError && (
          <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-400 font-medium leading-snug">
            {helperError}
          </p>
        )}
      </div>
    </div>
  );
}
