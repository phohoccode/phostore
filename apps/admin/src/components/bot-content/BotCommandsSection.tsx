'use client';

import React from 'react';
import { Bot, RotateCcw, Eye, AlertCircle, Info, Terminal } from 'lucide-react';
import { BotContentField, botCommandRegistry } from '@sumistore/contracts';

interface BotCommandsSectionProps {
  fields: Array<BotContentField & { value: string; overridden: boolean }>;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onPreview: (key: string, description: string, value: string) => void;
  onResetKey: (key: string, description: string, defaultValue: string) => void;
  isOwner: boolean;
}

export function BotCommandsSection({
  fields,
  values,
  onChange,
  onPreview,
  onResetKey,
  isOwner,
}: BotCommandsSectionProps) {
  const commandFields = fields.filter((f) => f.type === 'command_description');

  return (
    <div className="space-y-4">
      {/* Informational Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-brand-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Danh sách 9 lệnh điều hướng Telegram
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Tên lệnh cố định theo hệ thống. Bạn có thể tùy chỉnh câu mô tả xuất hiện trong danh sách gợi ý khi người dùng gõ phím trên Telegram.
          </p>
        </div>

        <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
          Đã ngừng sử dụng: <span className="line-through text-slate-400">/nap</span>, <span className="line-through text-slate-400">/sodu</span>
        </div>
      </div>

      {/* Commands List Grid */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden">
        {commandFields.map((field) => {
          const commandItem = botCommandRegistry.find(
            (c) => `commands.${c.command}.description` === field.key
          );
          const commandName = commandItem?.command || field.key.split('.')[1] || 'command';
          const currentValue = values[field.key] ?? field.value;
          const isOverridden = field.overridden || currentValue !== field.default;
          const isEditedLocally = currentValue !== field.value;

          // Validation checks
          const hasNewlines = /[\r\n]/.test(currentValue);
          const hasAngleBrackets = /[<>]/.test(currentValue);
          const isTooLong = currentValue.length > field.maxLength;
          const hasError = hasNewlines || hasAngleBrackets || isTooLong;

          return (
            <div
              key={field.key}
              className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
            >
              {/* Command Identifier & Badge */}
              <div className="w-full md:w-56 shrink-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs sm:text-sm font-bold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200/80">
                    /{commandName}
                  </span>

                  {isEditedLocally ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      Chưa lưu
                    </span>
                  ) : isOverridden ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      Đã chỉnh
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
                      Mặc định
                    </span>
                  )}
                </div>

                {commandItem?.aliases && commandItem.aliases.length > 0 && (
                  <p className="text-[11px] text-slate-400">
                    Bí danh: {commandItem.aliases.map((a) => `/${a}`).join(', ')}
                  </p>
                )}
              </div>

              {/* Description Input & Counter */}
              <div className="flex-1 space-y-1.5 min-w-0">
                <div className="relative">
                  <input
                    type="text"
                    value={currentValue}
                    onChange={(e) => onChange(field.key, e.target.value)}
                    disabled={!isOwner}
                    maxLength={field.maxLength}
                    placeholder={field.default}
                    className={`w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border bg-white text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:cursor-not-allowed ${
                      hasError ? 'border-rose-300 ring-2 ring-rose-500/10' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  />
                </div>

                {/* Validation Warnings */}
                {hasNewlines && (
                  <p className="text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Mô tả lệnh Telegram không được chứa ký tự xuống dòng.</span>
                  </p>
                )}
                {hasAngleBrackets && (
                  <p className="text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Không sử dụng ký tự &lt; hoặc &gt; (chỉ sử dụng văn bản thuần).</span>
                  </p>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="truncate max-w-xs">
                    Mặc định: <code className="font-mono text-slate-600">{field.default}</code>
                  </span>
                  <span className={currentValue.length >= field.maxLength ? 'text-amber-600 font-semibold' : ''}>
                    {currentValue.length}/{field.maxLength}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1.5 shrink-0 self-end md:self-center">
                <button
                  type="button"
                  onClick={() => onPreview(field.key, field.description, currentValue)}
                  title="Xem trước hiển thị"
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                </button>

                {(isOverridden || isEditedLocally) && (
                  <button
                    type="button"
                    onClick={() => onResetKey(field.key, field.description, field.default)}
                    disabled={!isOwner}
                    title="Khôi phục mô tả mặc định"
                    className="p-2 rounded-xl text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

