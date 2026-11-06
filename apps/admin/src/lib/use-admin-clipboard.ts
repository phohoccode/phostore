'use client';
import { useCallback, useRef } from 'react';
import { copyText } from './admin-feedback';
import { useNotifications } from './notifications';
export function useAdminClipboard() {
  const pending = useRef(false);
  const notify = useNotifications();
  return useCallback(
    async (value: string): Promise<boolean> => {
      if (pending.current) return false;
      pending.current = true;
      try {
        if (!(await copyText(value))) {
          notify.error(new Error('CLIPBOARD_FAILED'), 'clipboard');
          return false;
        }
        notify.success('clipboard');
        return true;
      } finally {
        pending.current = false;
      }
    },
    [notify],
  );
}
