import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { ReadExecutor } from './database.service.js';

export async function requireOwner(writer: ReadExecutor, subject: string): Promise<string> {
  const actor = (
    await writer.query<{ id: string }>(
      "SELECT id FROM admin_users WHERE auth_subject=$1 AND active=true AND role='OWNER'",
      [subject],
    )
  ).rows[0];
  if (!actor) throw new ForbiddenException();
  return actor.id;
}
export async function auditMutation(
  writer: ReadExecutor,
  input: {
    actorId: string;
    subject: string;
    action: string;
    aggregate: string;
    id?: string;
    requestId: string;
    metadata?: Record<string, unknown>;
  },
) {
  await requireOwner(writer, input.subject);
  const result = await writer.query(
    `INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,aggregate_id,metadata)
    VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING 1 AS written`,
    [
      input.actorId,
      input.subject,
      input.action,
      input.aggregate,
      input.id ?? null,
      JSON.stringify({ ...input.metadata, source: 'api-v2', requestId: input.requestId }),
    ],
  );
  if (result.rows.length !== 1) throw new ServiceUnavailableException();
}
