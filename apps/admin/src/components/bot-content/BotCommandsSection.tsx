'use client';

import React from 'react';
import { RotateCcw, Eye, AlertCircle, Terminal } from 'lucide-react';
import { BotContentField, botCommandRegistry } from '@sumistore/contracts';
import { ActionBadge, StatusBadge } from '../Badge';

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
  const commandFields = (fields || []).filter((f) => f.type === 'command_description');

  return (
    <div className="space-y-4">
      {/* Informational Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-none bg-white border border-slate-200/90 dark:bg-slate-900 dark:border-slate-800">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-brand-600 dark:text-brand-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Danh sách 9 lệnh điều hướng Telegram
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tên lệnh cố định. Chỉ chỉnh mô tả hiển thị cho khách.
          </p>
        </div>
      </div>

      {/* Commands List Grid */}
      <div className="rounded-none bg-white border border-slate-200/90 divide-y divide-slate-100 overflow-hidden dark:bg-slate-900 dark:border-slate-800 dark:divide-slate-800">
        {commandFields.map((field) => {
          const commandItem = botCommandRegistry.find(
            (c) => `commands.${c.command}.description` === field.key,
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
              className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors"
            >
              {/* Command Identifier & Badge */}
              <div className="w-full md:w-56 shrink-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center h-6 font-mono text-xs sm:text-sm font-bold leading-none text-slate-900 bg-slate-100 px-2.5 rounded-none border border-slate-200/80 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700">
                    /{commandName}
                  </span>

                  {isEditedLocally ? (
                    <ActionBadge tone="warning">Chưa lưu</ActionBadge>
                  ) : isOverridden ? (
                    <StatusBadge tone="info">Đã chỉnh</StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Mặc định</StatusBadge>
                  )}
                </div>

                {commandItem?.aliases && commandItem.aliases.length > 0 && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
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
                    aria-invalid={hasError}
                    className={`form-field w-full px-3.5 text-xs sm:text-sm border bg-white text-slate-900 placeholder:text-slate-400 transition-colors disabled:bg-slate-50 disabled:cursor-not-allowed dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-900 ${
                      hasError
                        ? 'border-rose-300 dark:border-rose-700'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                    }`}
                  />
                </div>

                {/* Validation Warnings */}
                {hasNewlines && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Mô tả lệnh Telegram không được chứa ký tự xuống dòng.</span>
                  </p>
                )}
                {hasAngleBrackets && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Không sử dụng ký tự &lt; hoặc &gt; (chỉ sử dụng văn bản thuần).</span>
                  </p>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                  <span className="truncate max-w-xs">
                    Mặc định: <span className="font-medium text-slate-600 dark:text-slate-300">{field.default}</span>
                  </span>
                  <span
                    className={`tabular-nums ${
                      currentValue.length >= field.maxLength ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''
                    }`}
                  >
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
                  className="control-icon-compact text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors justify-center"
                >
                  <Eye className="w-4 h-4" />
                </button>

                {(isOverridden || isEditedLocally) && (
                  <button
                    type="button"
                    onClick={() => onResetKey(field.key, field.description, field.default)}
                    disabled={!isOwner}
                    title="Khôi phục mô tả mặc định"
                    className="control-icon-compact text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 dark:hover:text-amber-400 transition-colors disabled:opacity-50 justify-center"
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
