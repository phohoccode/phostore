'use client';

import { useState, useCallback, useRef } from 'react';
import { AdminApiError } from './admin-errors';
import { friendlyError } from './admin-feedback';
import { createWalletReadGate } from './wallet-read';

export interface SupplierWalletCardOptions<TSnapshot> {
  /** Fetches the latest persisted snapshot without forcing an upstream POST. */
  fetchSnapshot: (signal?: AbortSignal) => Promise<TSnapshot>;
  /** Triggers a manual upstream refresh and returns the refreshed snapshot. */
  refreshSnapshot: () => Promise<TSnapshot>;
  /** Handles 401/session expiry errors; returns true when navigation/auth took over. */
  handleAuthError: (err: unknown) => boolean;
  /** Extracts an optional cooldown timestamp directly from a fetched/refreshed snapshot. */
  getRefreshAvailableAt?: (snapshot: TSnapshot) => string | null | undefined;
  /** Side-effect invoked whenever a fresh snapshot is received (e.g. badge updates). */
  onSnapshot?: (snapshot: TSnapshot) => void;
  /** Error codes whose conflict implies another reader just updated the snapshot. */
  reconcileErrorCodes?: readonly string[];
}

export interface SupplierWalletCardState<TSnapshot> {
  snapshot: TSnapshot | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  cooldownUntil: string | null;
  read: (signal?: AbortSignal, background?: boolean) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * Coordinates snapshot reads, background polling guards, manual refreshes, and
 * cooldown/conflict recovery for a single supplier wallet card.
 */
export function useSupplierWalletCard<TSnapshot>(
  options: SupplierWalletCardOptions<TSnapshot>,
): SupplierWalletCardState<TSnapshot> {
  const [snapshot, setSnapshot] = useState<TSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<string | null>(null);

  const refreshPending = useRef(false);
  const gate = useRef(createWalletReadGate()).current;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const applySnapshot = useCallback((nextSnapshot: TSnapshot) => {
    setSnapshot(nextSnapshot);
    const nextCooldown = optionsRef.current.getRefreshAvailableAt?.(nextSnapshot);
    if (nextCooldown) {
      setCooldownUntil(nextCooldown);
    }
    optionsRef.current.onSnapshot?.(nextSnapshot);
    setError(null);
  }, []);

  const read = useCallback(
    async (signal?: AbortSignal, background = false) => {
      const sequence = gate.start(background);
      if (sequence === null) return;
      if (!background) {
        setIsLoading(true);
        setError(null);
      }
      try {
        const nextSnapshot = await optionsRef.current.fetchSnapshot(signal);
        if (signal?.aborted || !gate.isCurrent(sequence)) return;
        applySnapshot(nextSnapshot);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (!gate.isCurrent(sequence)) return;
        if (optionsRef.current.handleAuthError(err)) return;
        if (!background) {
          setError(friendlyError(err));
        }
      } finally {
        gate.finish(sequence);
        if (!background) setIsLoading(false);
      }
    },
    [applySnapshot, gate],
  );

  const refresh = useCallback(async () => {
    if (refreshPending.current) return;
    refreshPending.current = true;
    setIsRefreshing(true);
    const foregroundSeq = gate.start(false);
    try {
      const nextSnapshot = await optionsRef.current.refreshSnapshot();
      applySnapshot(nextSnapshot);
    } catch (err: unknown) {
      const { handleAuthError, reconcileErrorCodes, fetchSnapshot } = optionsRef.current;
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      if (err instanceof AdminApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setCooldownUntil(new Date(Date.now() + err.retryAfterSeconds * 1000).toISOString());
      }
      if (
        err instanceof AdminApiError &&
        reconcileErrorCodes &&
        reconcileErrorCodes.includes(err.code)
      ) {
        // Another reader may just have refreshed the wallet. A refresh conflict
        // does not invalidate a successful snapshot or its balance.
        try {
          const reconciled = await fetchSnapshot();
          setSnapshot(reconciled);
          setError(null);
          return;
        } catch (readError) {
          if (handleAuthError(readError)) return;
          setError(friendlyError(readError));
          return;
        }
      }
      setError(message);
    } finally {
      if (foregroundSeq !== null) gate.finish(foregroundSeq);
      refreshPending.current = false;
      setIsRefreshing(false);
    }
  }, [applySnapshot, gate]);

  return {
    snapshot,
    isLoading,
    isRefreshing,
    error,
    cooldownUntil,
    read,
    refresh,
  };
}
