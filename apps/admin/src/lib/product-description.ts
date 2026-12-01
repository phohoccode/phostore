/**
 * Product Description Normalizer & Security Helpers
 *
 * Normalizes plain text product descriptions into clean, safe Markdown
 * without altering standard Markdown documents or breaking data structures
 * (code blocks, JSON, punctuation, URLs, numbered lists).
 */

/**
 * Checks whether the input string has markers indicating it was authored as standard Markdown.
 */
export function isStandardMarkdown(text: string | null | undefined): boolean {
  if (!text || typeof text !== 'string') return false;

  // 1. Markdown headings (# H1, ## H2, etc.)
  if (/(?:^|\n)#{1,6}[ \t]+\S/.test(text)) return true;

  // 2. Fenced code blocks (``` or ~~~)
  if (/(?:^|\n)```[\s\S]*?```|(?:^|\n)~~~[\s\S]*?~~~/.test(text)) return true;

  // 3. Markdown tables (row with pipes followed by delimiter row |---|)
  if (/(?:^|\n)\|?.+\|.+\|\s*\n\s*\|?[-: ]+\|[-| :]*\|/.test(text)) return true;

  // 4. Markdown links or images [text](url) or ![alt](url)
  if (/!?\[[^\]\r\n]+\]\((?:https?:\/\/[^\s)]+|\/[^\s)]+|#[^\s)]+)\)/.test(text)) return true;

  // 5. Standard Markdown bullet lists using -, *, or + followed by space
  if (/(?:^|\n)[ \t]*[-*+][ \t]+\S/.test(text)) return true;

  // 6. Markdown blockquotes (> quote)
  if (/(?:^|\n)>[ \t]+\S/.test(text)) return true;

  // 7. Markdown inline formatting: **bold**, __bold__, ~~strikethrough~~
  if (/\*\*[^*\r\n]+\*\*|__(?!_)[^_\r\n]+__|~~[^~\r\n]+~~/.test(text)) return true;

  return false;
}

/**
 * Verifies if an URL is safe to render as a clickable link.
 * Blocks dangerous protocols like javascript:, data:, vbscript:, file:, protocol-relative //, and malformed schemes.
 */
export function isSafeUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || /^\/\//.test(trimmed)) return false;
  // Safe protocols: https://, http://, mailto:, tel:, single-slash relative paths (/foo) or #anchor
  return /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(trimmed);
}

/** Ensures announcement CTA links stay either safe same-origin relative paths or clean https:// URLs. */
export function safeAnnouncementCtaUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || /^\/\//.test(trimmed)) return null;
  if (/^\/(?!\/)/.test(trimmed)) {
    return /^[A-Za-z][A-Za-z0-9+.-]*:/.test(trimmed) ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Normalizes product description.
 * - If input is null, undefined, or empty: returns empty string.
 * - If input is already standard Markdown: returns raw string as-is (render nguyên bản).
 * - If input is plain text:
 *   1. Preserves meaningful line breaks and spacing.
 *   2. Converts bullet '•' at line start into markdown list items '- ' preserving indentation.
 *   3. Ensures clean separation around lists so CommonMark parsers recognize them.
 *   4. Does NOT convert arbitrary text into headings (preserves exact content).
 *   5. Preserves JSON, URLs, numbered lists (1.), and punctuation intact.
 */
export function normalizeProductDescription(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  if (!raw.trim()) return '';

  // Preserve standard Markdown untouched
  if (isStandardMarkdown(raw)) {
    return raw;
  }

  const normalizedEol = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalizedEol.split('\n');
  const result: string[] = [];

  let inFencedCode = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Track fenced code blocks if any appear in plain text
    if (/^(?:```|~~~)/.test(trimmed)) {
      inFencedCode = !inFencedCode;
      result.push(line);
      continue;
    }

    if (inFencedCode) {
      result.push(line);
      continue;
    }

    // Check if line starts with a bullet point: • or \u2022
    const bulletMatch = line.match(/^(\s*)[•\u2022]\s*(.*)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1];
      const itemText = bulletMatch[2];

      // If previous line was non-empty and not already a list item, add blank line
      if (
        result.length > 0 &&
        result[result.length - 1].trim() !== '' &&
        !/^(\s*[-*+]|\s*\d+\.)\s+/.test(result[result.length - 1])
      ) {
        result.push('');
      }

      result.push(`${indent}- ${itemText}`);
      continue;
    }

    // Check if line starts with a numbered list: e.g. 1. , 2.
    const numberedMatch = line.match(/^(\s*\d+\.\s+.*)$/);
    if (numberedMatch) {
      // If previous line was non-empty and not already a list item, add blank line
      if (
        result.length > 0 &&
        result[result.length - 1].trim() !== '' &&
        !/^(\s*[-*+]|\s*\d+\.)\s+/.test(result[result.length - 1])
      ) {
        result.push('');
      }

      result.push(line);
      continue;
    }

    // Non-list line
    // If previous line was a list item and current line is non-empty, insert blank line to terminate list cleanly
    if (
      trimmed !== '' &&
      result.length > 0 &&
      /^(\s*[-*+]|\s*\d+\.)\s+/.test(result[result.length - 1])
    ) {
      result.push('');
    }

    // If this non-blank line is followed immediately by another non-blank line that is NOT a list item or code block,
    // preserve line break by adding two trailing spaces for CommonMark hard line break
    const nextLine = i + 1 < lines.length ? lines[i + 1] : null;
    if (
      trimmed !== '' &&
      nextLine !== null &&
      nextLine.trim() !== '' &&
      !/^(\s*[•\u2022]|\s*\d+\.|\s*[-*+]|```|~~~)/.test(nextLine)
    ) {
      result.push(`${line}  `);
    } else {
      result.push(line);
    }
  }

  return result.join('\n');
}

/**
 * Cleans and formats raw product description text for Admin editing:
 * 1. Normalizes line breaks (\r\n -> \n).
 * 2. Removes zero-width and invisible control characters.
 * 3. Strips superficial HTML tags (<b>, <span>, <br>, etc.) and converts entities.
 * 4. Normalizes bullet points (•, ●, ▪, ✦, ★, ✓, ✔, +, *) into standard Markdown "- ".
 * 5. Cleans trailing whitespace from each line.
 * 6. Collapses 3 or more consecutive blank lines into a single blank line.
 * 7. Trims leading and trailing whitespace.
 */
export function cleanProductDescription(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  if (!raw.trim()) return '';

  let text = raw
    // 1. Line endings
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // 2. Invisible & zero-width characters
    .replace(/[\u200B\u200C\u200D\uFEFF\u200E\u200F]/g, '')
    .replace(/\u00A0/g, ' ');

  // 3. HTML entities & basic HTML formatting tags
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:b|strong|i|em|u|s|strike|span|div|p|font)(?:\s+[^>]*)?>/gi, '');

  // 4. Per-line cleanup & bullet normalization
  const lines = text.split('\n');
  const cleanedLines = lines.map((line) => {
    // Clean trailing whitespace
    let l = line.trimEnd();
    // Normalize non-standard bullet characters at line start into standard "- "
    l = l.replace(/^([ \t]*)[•●▪▫◦✦★✓✔+*][ \t]+/, '$1- ');
    return l;
  });

  text = cleanedLines.join('\n');

  // 5. Collapse 3+ consecutive newlines into 2 (1 blank line)
  text = text.replace(/\n{3,}/g, '\n\n');

  // 6. Trim overall text
  return text.trim();
}
