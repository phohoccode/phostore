'use client';

import React from 'react';
import { MarkdownContent, type MarkdownContentProps } from '@/components/MarkdownContent';

export interface ProductDescriptionProps extends MarkdownContentProps {}

/**
 * ProductDescription
 *
 * Renders product description safely with Markdown and GFM support.
 * Wraps the shared MarkdownContent component adhering strictly to PhoStore Flat UI.
 */
export function ProductDescription({
  fallbackText = 'Chưa có thông tin mô tả chi tiết cho sản phẩm này.',
  ...props
}: ProductDescriptionProps) {
  return <MarkdownContent fallbackText={fallbackText} {...props} />;
}
