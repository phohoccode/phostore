import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service.js';

@Injectable()
export class AdminSessionService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  read(subject: string) {
    return this.database.read(async (reader) => {
      const result = await reader.query<{ id: string; role: 'OWNER' | 'ADMIN' }>(
        `SELECT id,role FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('OWNER','ADMIN')`,
        [subject],
      );
      const row = result.rows[0];
      if (!row) throw new ForbiddenException();
      return {
        subject,
        role: row.role,
        isOwner: row.role === 'OWNER',
        capabilities: {
          catalogRead: true,
          catalogDraftWrite: row.role === 'OWNER',
          settingsRead: true,
          settingsWrite: row.role === 'OWNER',
          promotionsRead: true,
          promotionsWrite: row.role === 'OWNER',
          supplierRead: true,
          supplierOperations: false,
          auditRead: true,
        },
      };
    });
  }
}
