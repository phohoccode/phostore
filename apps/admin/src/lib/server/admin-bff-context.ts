import type { NextRequest, NextResponse } from 'next/server';
import type { AdminServerClient } from '@sumistore/admin-server';
export type ErrorResponse = (
  status: number,
  code: string,
  requestId: string,
  extra?: { reasonCodes?: string[]; retryAfterSeconds?: number },
) => NextResponse;

export type SuccessResponse = <T>(
  data: T,
  requestId: string,
  extraHeaders?: HeadersInit,
) => NextResponse;

export type AdminBffContext = {
  request: NextRequest;
  path: string[];
  key: string;
  requestId: string;
  client: AdminServerClient;
  errorResponse: ErrorResponse;
  successResponse: SuccessResponse;
};

export type AdminBffMutationContext = AdminBffContext & {
  session: { role: string };
  invalidatePublicCatalogCache: () => void;
};
