BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('INFO','PROMOTION','MAINTENANCE','IMPORTANT')),
  placements text[] NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  priority integer NOT NULL DEFAULT 0 CHECK (priority BETWEEN -1000 AND 1000),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  published_at timestamptz,
  cta_label text,
  cta_url text,
  created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  CONSTRAINT announcements_title_valid CHECK (length(btrim(title)) BETWEEN 1 AND 160 AND title=btrim(title)),
  CONSTRAINT announcements_body_valid CHECK (length(btrim(body)) BETWEEN 1 AND 10000 AND body=btrim(body)),
  CONSTRAINT announcements_placements_valid CHECK (
    cardinality(placements) BETWEEN 1 AND 3 AND
    placements <@ ARRAY['BAR','CENTER','MODAL']::text[]
  ),
  CONSTRAINT announcements_dates_valid CHECK (ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT announcements_cta_pair CHECK ((cta_label IS NULL) = (cta_url IS NULL)),
  CONSTRAINT announcements_cta_label_valid CHECK (cta_label IS NULL OR (length(btrim(cta_label)) BETWEEN 1 AND 80 AND cta_label=btrim(cta_label))),
  CONSTRAINT announcements_cta_url_valid CHECK (cta_url IS NULL OR (cta_url LIKE '/%' AND cta_url NOT LIKE '//%' AND cta_url !~ '^[A-Za-z][A-Za-z0-9+.-]*:'))
);

CREATE INDEX announcements_public_idx ON announcements(priority DESC, published_at DESC NULLS LAST, starts_at DESC, id DESC)
  WHERE status='PUBLISHED';
CREATE INDEX announcements_admin_idx ON announcements(status, updated_at DESC, id DESC);
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

COMMIT;
