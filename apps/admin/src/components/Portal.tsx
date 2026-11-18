'use client';

import React, { useEffect, useState, ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface PortalProps {
  children: ReactNode;
}

/**
 * SSR-safe React Portal component.
 * Renders children into document.body on client mount.
 * Prevents stacking context and containing block bugs from parent CSS animations/transforms.
 */
export function Portal({ children }: PortalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (
    (process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT)) &&
    typeof document === 'undefined'
  ) {
    return <>{children}</>;
  }

  if (!mounted || typeof document === 'undefined') {
    return null;
  }

  return createPortal(children, document.body);
}

