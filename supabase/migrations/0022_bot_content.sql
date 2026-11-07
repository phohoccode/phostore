BEGIN;
-- Reuse settings/RLS and audit_logs; defaults remain code-owned, not business data.
INSERT INTO settings(key,value) VALUES('bot_content_v1','{"revision":0,"values":{}}')
ON CONFLICT(key) DO NOTHING;
INSERT INTO settings(key,value) VALUES('bot_commands_sync_v1','{"status":"UNKNOWN","revision":null,"checkedAt":null,"errorCode":null}')
ON CONFLICT(key) DO NOTHING;
COMMIT;
