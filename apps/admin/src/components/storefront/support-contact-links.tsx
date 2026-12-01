'use client';

import React, { useId } from 'react';
import { Send } from 'lucide-react';
import { getSupportSocialLinks } from '@/config/site-legal';
import { cn } from '@/lib/utils';

export function FacebookIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M13.5 21v-8.2h2.75l.41-3.2H13.5V7.55c0-.93.26-1.56 1.59-1.56h1.7V3.13A22.7 22.7 0 0 0 14.32 3c-2.45 0-4.12 1.5-4.12 4.24V9.6H7.44v3.2H10.2V21h3.3Z" />
    </svg>
  );
}

export function ZaloIcon({ className = 'h-4 w-4' }: { className?: string }) {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <path
            d="M8.6 9.1h6.8l-6.6 5.4h6.7"
            stroke="black"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <path
        d="M12 3C6.75 3 2.5 6.79 2.5 11.46c0 2.47 1.19 4.69 3.09 6.24-.17.87-.62 2.23-1.17 3.22 1.37-.23 2.99-.72 4.11-1.24 1.07.31 2.22.49 3.47.49 5.25 0 9.5-3.79 9.5-8.46C21.5 6.79 17.25 3 12 3Z"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
    </svg>
  );
}

export interface SupportContactLinksProps {
  telegramUrl?: string | null;
  facebookUrl?: string | null;
  zaloUrl?: string | null;
  telegramLabel?: string;
  showTelegram?: boolean;
  showLabels?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  telegramClassName?: string;
}

/**
 * Renders customer support links (Telegram CTA + optional Facebook & Zalo icon links
 * configured via NEXT_PUBLIC_FACEBOOK_URL and NEXT_PUBLIC_ZALO_URL).
 */
export function SupportContactLinks({
  telegramUrl,
  facebookUrl,
  zaloUrl,
  telegramLabel = 'Telegram',
  showTelegram = true,
  showLabels = true,
  size = 'md',
  className,
  telegramClassName,
}: SupportContactLinksProps) {
  const links = getSupportSocialLinks({
    telegramUrl,
    facebookUrl,
    zaloUrl,
  });

  const buttonHeightClass = size === 'sm' ? 'control-compact' : 'control';
  const iconButtonClass = size === 'sm' ? 'control-icon-compact' : 'control-icon';
  const iconClass = 'h-3.5 w-3.5 shrink-0';
  const sharedLabelButtonClass = cn(
    buttonHeightClass,
    size === 'sm'
      ? 'w-[var(--control-compact-height)] px-0 sm:w-auto sm:gap-1.5 sm:px-3'
      : 'w-[var(--control-height)] px-0 sm:w-auto sm:gap-2 sm:px-3.5',
    'inline-flex shrink-0 items-center justify-center whitespace-nowrap text-xs font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2',
  );

  if (!showTelegram && !links.facebookUrl && !links.zaloUrl) {
    return null;
  }

  return (
    <div className={cn('inline-flex flex-nowrap items-center gap-2', className)}>
      {showTelegram && (
        <a
          href={links.telegramUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Liên hệ qua ${telegramLabel}`}
          title={`Liên hệ qua ${telegramLabel}`}
          className={cn(
            sharedLabelButtonClass,
            'bg-[#2AABEE] hover:bg-[#229ED9] focus-visible:ring-sky-500',
            telegramClassName,
          )}
        >
          <Send className={iconClass} />
          <span className="hidden sm:inline">{telegramLabel}</span>
        </a>
      )}

      {links.facebookUrl && (
        <a
          href={links.facebookUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Liên hệ qua Facebook"
          title="Liên hệ qua Facebook"
          className={cn(
            showLabels
              ? sharedLabelButtonClass
              : cn(
                  iconButtonClass,
                  'inline-flex shrink-0 items-center justify-center text-xs font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2',
                ),
            'bg-[#1877F2] hover:bg-[#166FE5] focus-visible:ring-blue-500',
          )}
        >
          <FacebookIcon className={iconClass} />
          {showLabels && <span className="hidden sm:inline">Facebook</span>}
        </a>
      )}

      {links.zaloUrl && (
        <a
          href={links.zaloUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Liên hệ qua Zalo"
          title="Liên hệ qua Zalo"
          className={cn(
            showLabels
              ? sharedLabelButtonClass
              : cn(
                  iconButtonClass,
                  'inline-flex shrink-0 items-center justify-center text-xs font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2',
                ),
            'bg-[#0068FF] hover:bg-[#005CE6] focus-visible:ring-blue-500',
          )}
        >
          <ZaloIcon className={iconClass} />
          {showLabels && <span className="hidden sm:inline">Zalo</span>}
        </a>
      )}
    </div>
  );
}
