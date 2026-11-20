import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

const errors: Record<number, [string, string]> = {
  400: ['INVALID_REQUEST', 'Invalid request.'],
  401: ['AUTH_REQUIRED', 'Authentication required.'],
  403: ['FORBIDDEN', 'Access denied.'],
  404: ['NOT_FOUND', 'Route not found.'],
  405: ['READ_ONLY', 'API V2 is read-only.'],
  409: ['CAPABILITY_UNAVAILABLE', 'Supplier capability unavailable.'],
  413: ['BODY_TOO_LARGE', 'Request body too large.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type.'],
  429: ['RATE_LIMITED', 'Too many requests.'],
  503: ['DEPENDENCY_UNAVAILABLE', 'Service unavailable.'],
};
export function errorEnvelope(status: number, requestId: string) {
  const [code, message] = errors[status] ?? ['INTERNAL_ERROR', 'Internal server error.'];
  return { error: { code, message }, requestId };
}

export function sendSafeError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  const rawStatus =
    error instanceof HttpException
      ? error.getStatus()
      : error && typeof error === 'object' && 'statusCode' in error
        ? error.statusCode
        : 500;
  const status = typeof rawStatus === 'number' && errors[rawStatus] ? rawStatus : 500;
  return reply.code(status).send(errorEnvelope(status, request.id));
}

@Catch()
export class ApiV2ExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    sendSafeError(error, http.getRequest<FastifyRequest>(), http.getResponse<FastifyReply>());
  }
}
