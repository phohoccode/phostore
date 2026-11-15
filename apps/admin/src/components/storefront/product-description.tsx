import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { normalizeProductDescription, isSafeUrl } from '@/lib/product-description';
import { cn } from '@/lib/utils';

export interface ProductDescriptionProps {
  /**
   * Raw description string from public catalog API.
   * Can be Markdown, plain text with bullets/newlines, or empty.
   */
  content?: string | null;
  /**
   * Additional container CSS classes.
   */
  className?: string;
  /**
   * Text to display when description is empty or whitespace only.
   */
  fallbackText?: string;
}

/**
 * Custom Markdown component renderers adhering strictly to PhoStore Flat UI:
 * - Semantic HTML tags
 * - Accessible keyboard focus rings
 * - Responsive 320px+ with horizontally scrollable tables and code blocks
 * - No heavy background cards or boxes around items
 * - Safe external link attributes (target="_blank", rel="noopener noreferrer")
 */
const markdownComponents: Components = {
  a({ href, children, ...props }) {
    if (!isSafeUrl(href)) {
      return <span className="font-medium text-slate-700">{children}</span>;
    }

    const isExternal = Boolean(href && /^(?:https?:|\/\/)/i.test(href));

    return (
      <a
        href={href}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        className="font-medium text-brand-600 underline underline-offset-2 hover:text-brand-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-xs break-all"
        {...props}
      >
        {children}
      </a>
    );
  },

  h1({ children, ...props }) {
    return (
      <h1
        className="mt-4 mb-2 text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-snug"
        {...props}
      >
        {children}
      </h1>
    );
  },

  h2({ children, ...props }) {
    return (
      <h2
        className="mt-3.5 mb-1.5 text-sm sm:text-base font-bold tracking-tight text-slate-900 leading-snug"
        {...props}
      >
        {children}
      </h2>
    );
  },

  h3({ children, ...props }) {
    return (
      <h3
        className="mt-3 mb-1 text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-800 leading-snug"
        {...props}
      >
        {children}
      </h3>
    );
  },

  h4({ children, ...props }) {
    return (
      <h4
        className="mt-2.5 mb-1 text-xs font-bold uppercase tracking-wider text-slate-700"
        {...props}
      >
        {children}
      </h4>
    );
  },

  p({ children, ...props }) {
    return (
      <p
        className="my-2 text-xs sm:text-sm text-slate-600 leading-relaxed break-words [overflow-wrap:anywhere] last:mb-0"
        {...props}
      >
        {children}
      </p>
    );
  },

  ul({ children, ...props }) {
    return (
      <ul
        className="my-2 list-disc list-outside pl-4 space-y-1 text-xs sm:text-sm text-slate-600 leading-relaxed"
        {...props}
      >
        {children}
      </ul>
    );
  },

  ol({ children, ...props }) {
    return (
      <ol
        className="my-2 list-decimal list-outside pl-4 space-y-1 text-xs sm:text-sm text-slate-600 leading-relaxed"
        {...props}
      >
        {children}
      </ol>
    );
  },

  li({ children, ...props }) {
    return (
      <li className="pl-0.5 break-words [overflow-wrap:anywhere]" {...props}>
        {children}
      </li>
    );
  },

  blockquote({ children, ...props }) {
    return (
      <blockquote
        className="my-3 border-l-2 border-brand-500/60 pl-3.5 py-1 text-xs sm:text-sm text-slate-600 italic [overflow-wrap:anywhere]"
        {...props}
      >
        {children}
      </blockquote>
    );
  },

  table({ children, ...props }) {
    return (
      <div className="my-3 w-full overflow-x-auto rounded-xl border border-slate-200/90 bg-white">
        <table
          className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm"
          {...props}
        >
          {children}
        </table>
      </div>
    );
  },

  thead({ children, ...props }) {
    return <thead className="bg-slate-50/80 font-semibold text-slate-800" {...props}>{children}</thead>;
  },

  th({ children, ...props }) {
    return (
      <th
        scope="col"
        className="px-3 py-2 text-left font-semibold text-slate-800 border-b border-slate-200 text-xs sm:text-sm"
        {...props}
      >
        {children}
      </th>
    );
  },

  td({ children, ...props }) {
    return (
      <td
        className="px-3 py-2 text-slate-600 border-b border-slate-100 text-xs sm:text-sm"
        {...props}
      >
        {children}
      </td>
    );
  },

  pre({ children, ...props }) {
    return (
      <div className="my-3 w-full overflow-x-auto rounded-xl bg-slate-900 border border-slate-800 text-slate-100 shadow-2xs">
        <pre className="p-3.5 text-xs sm:text-sm font-mono leading-relaxed overflow-x-auto" {...props}>
          {children}
        </pre>
      </div>
    );
  },

  code({ className, children, ...props }) {
    const isBlock = Boolean(className) || (typeof children === 'string' && children.includes('\n'));
    if (isBlock) {
      return (
        <code className="text-slate-100 font-mono text-xs sm:text-sm" {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] sm:text-xs font-mono text-slate-800 break-words border border-slate-200/60"
        {...props}
      >
        {children}
      </code>
    );
  },

  hr({ ...props }) {
    return <hr className="my-4 border-slate-200" {...props} />;
  },
};

/**
 * ProductDescription
 *
 * Renders product description safely with Markdown and GFM support.
 * Automatically normalizes unstructured plain text with bullets and preserved newlines,
 * while keeping standard Markdown pristine without unwanted mutations.
 */
export function ProductDescription({
  content,
  className,
  fallbackText,
}: ProductDescriptionProps) {
  const normalized = normalizeProductDescription(content);

  if (!normalized) {
    return (
      <div className={cn('py-2 text-xs sm:text-sm text-slate-400 italic', className)}>
        {fallbackText || 'Chưa có thông tin mô tả chi tiết cho sản phẩm này.'}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'product-description prose prose-slate max-w-none text-xs sm:text-sm text-slate-600 leading-relaxed font-sans break-words [overflow-wrap:anywhere]',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={markdownComponents}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
