import { isIP } from 'node:net';

export const MAX_ENTITLEMENT_BYTES = 512 * 1024;
const MAX_BASE64_CHARS = Math.ceil(MAX_ENTITLEMENT_BYTES / 3) * 4;
export const MAX_SERIALIZED_ENTITLEMENT_BYTES = MAX_BASE64_CHARS + 1024;
const ENTITLEMENT_TAG = '__delivery_entitlement_v1';

export type ParsedEntitlement =
  | { kind: 'text'; value: string }
  | { kind: 'url'; value: string }
  | { kind: 'file'; filename: string; mimeType: string; bytes: Uint8Array };

export type EntitlementItem = Partial<
  Record<
    | 'raw'
    | 'key'
    | 'email'
    | 'password'
    | 'two_factor'
    | 'url'
    | 'base64'
    | 'filename'
    | 'mime_type'
    | 'mimeType',
    string | null | undefined
  >
> & { file?: Record<string, unknown> | null | undefined };

export function isJsonEntitlement(value: string): boolean {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && Object.keys(parsed).length > 0;
  } catch {
    return false;
  }
}

export function safeFilename(value: string): string {
  const filename = value.trim();
  const hasForbiddenChar =
    /[\\/"<>:|?*\u202a-\u202e\u2066-\u2069]/.test(filename) ||
    [...filename].some((char) => {
      const code = char.codePointAt(0)!;
      return code <= 0x1f || code === 0x7f;
    });
  if (
    !filename ||
    filename.length > 120 ||
    filename === '.' ||
    filename === '..' ||
    hasForbiddenChar ||
    filename.split('.').length > 8
  )
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  return filename;
}

export function safeMimeType(value: string): string {
  const mimeType = value.trim().toLowerCase();
  if (value.length > 120 || /[\r\n\0]/.test(value)) throw new Error('UNSAFE_ENTITLEMENT_FILE');
  const known = [
    'application/json', 'application/octet-stream', 'application/pdf', 'application/zip',
    'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/csv',
    'application/msword', 'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ];
  return known.includes(mimeType) ? mimeType : 'application/octet-stream';
}

function safeEntitlementUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('UNSAFE_ENTITLEMENT_URL');
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    isIP(host.replace(/^\[|\]$/g, '')) ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.invalid') ||
    host === 'sumistore.me' ||
    host.endsWith('.sumistore.me')
  )
    throw new Error('UNSAFE_ENTITLEMENT_URL');
  return url.toString();
}

function decodeBase64(value: string): Uint8Array {
  const normalized = value.trim();
  if (
    !normalized ||
    normalized.length > MAX_BASE64_CHARS ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)
  )
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  const bytes = Buffer.from(normalized, 'base64');
  if (
    !bytes.length ||
    bytes.length > MAX_ENTITLEMENT_BYTES ||
    bytes.toString('base64') !== normalized
  )
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  return new Uint8Array(bytes);
}

function tagged(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return record[ENTITLEMENT_TAG] === 'url' || record[ENTITLEMENT_TAG] === 'file' ? record : null;
}

export function parseEntitlement(value: string): ParsedEntitlement {
  const parsed = (() => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  })();
  const tag = tagged(parsed);
  if (tag?.[ENTITLEMENT_TAG] === 'url') {
    if (typeof tag.url !== 'string') throw new Error('UNSAFE_ENTITLEMENT_URL');
    return { kind: 'url', value: safeEntitlementUrl(tag.url) };
  }
  if (tag?.[ENTITLEMENT_TAG] === 'file') {
    if (
      typeof tag.filename !== 'string' ||
      typeof tag.mimeType !== 'string' ||
      typeof tag.base64 !== 'string'
    )
      throw new Error('UNSAFE_ENTITLEMENT_FILE');
    return {
      kind: 'file',
      filename: safeFilename(tag.filename),
      mimeType: safeMimeType(tag.mimeType),
      bytes: decodeBase64(tag.base64),
    };
  }
  return { kind: 'text', value };
}

function encodeUrl(value: string): string {
  return JSON.stringify({ [ENTITLEMENT_TAG]: 'url', url: safeEntitlementUrl(value) });
}

function encodeFile(filename: string, mimeType: string, base64: string): string {
  const bytes = decodeBase64(base64);
  return JSON.stringify({
    [ENTITLEMENT_TAG]: 'file',
    filename: safeFilename(filename),
    mimeType: safeMimeType(mimeType),
    base64: Buffer.from(bytes).toString('base64'),
  });
}

function hasUnsafeControlOrBidi(
  value: string,
  options: { allowWhitespaceControls: boolean; allowAngleBrackets: boolean },
): boolean {
  return [...value].some((char) => {
    const code = char.codePointAt(0)!;
    const isAsciiControl = options.allowWhitespaceControls
      ? code <= 0x1f && ![9, 10, 13].includes(code)
      : code <= 0x1f;
    return (
      isAsciiControl ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      (!options.allowAngleBrackets && (char === '<' || char === '>'))
    );
  });
}

/** Preserve bounded product text/JSON; presentation chooses a message or file. */
export function safeEntitlement(value: string): string {
  const json = isJsonEntitlement(value);
  const taggedValue = (() => {
    try {
      return tagged(JSON.parse(value));
    } catch {
      return null;
    }
  })();
  const unsafe = hasUnsafeControlOrBidi(value, {
    allowWhitespaceControls: true,
    allowAngleBrackets: json,
  });
  if (
    !value.trim() ||
    Buffer.byteLength(value, 'utf8') >
      (taggedValue?.[ENTITLEMENT_TAG] === 'file' ? MAX_SERIALIZED_ENTITLEMENT_BYTES : 65536) ||
    unsafe ||
    /sumistore|supplier_source|source_sentinel/i.test(value) ||
    (!json && /https?:|www\./i.test(value))
  )
    throw new Error('UNSAFE_ENTITLEMENT');
  parseEntitlement(value);
  return value;
}

/** Reject unsafe material rather than silently altering account/password bytes. */
export function safeCredential(value: string): string {
  const unsafe = hasUnsafeControlOrBidi(value, {
    allowWhitespaceControls: false,
    allowAngleBrackets: false,
  });
  if (
    !value ||
    value.length > 1500 ||
    unsafe ||
    /https?:|www\.|sumistore|supplier_source|source_sentinel/i.test(value)
  )
    throw new Error('UNSAFE_ENTITLEMENT');
  return value;
}

/** Prefer exact supplier bytes, validating any redundant nonempty representation. */
export function normalizeEntitlementItem(item: EntitlementItem): string {
  if (item.raw && item.key && item.raw !== item.key) throw new Error('INCONSISTENT_ENTITLEMENT');
  const raw = item.raw || item.key || undefined;
  const file = item.file;
  const fileBase64 =
    typeof file?.base64 === 'string'
      ? file.base64
      : typeof file?.content_base64 === 'string'
        ? file.content_base64
        : typeof file?.data === 'string'
          ? file.data
          : item.base64;
  if (item.url) {
    if (raw || fileBase64 || item.email || item.password || item.two_factor)
      throw new Error('INCONSISTENT_ENTITLEMENT');
    return safeEntitlement(encodeUrl(item.url));
  }
  if (fileBase64) {
    if (raw || item.email || item.password || item.two_factor)
      throw new Error('INCONSISTENT_ENTITLEMENT');
    const filename =
      (typeof file?.filename === 'string' ? file.filename : undefined) ||
      (typeof file?.name === 'string' ? file.name : undefined) ||
      item.filename ||
      'attachment.bin';
    const mimeType =
      (typeof file?.mimeType === 'string' ? file.mimeType : undefined) ||
      (typeof file?.mime_type === 'string' ? file.mime_type : undefined) ||
      item.mimeType ||
      item.mime_type ||
      'application/octet-stream';
    return safeEntitlement(encodeFile(filename, mimeType, fileBase64));
  }
  if (!item.email && !item.password && !item.two_factor) return safeEntitlement(raw ?? '');
  if (!item.email || !item.password) throw new Error('INCONSISTENT_ENTITLEMENT');
  const fields = [item.email, item.password, ...(item.two_factor ? [item.two_factor] : [])].map(
    safeCredential,
  );
  const structured = fields.join('|');
  if (raw !== undefined && raw !== structured) throw new Error('INCONSISTENT_ENTITLEMENT');
  return safeEntitlement(raw ?? structured);
}
