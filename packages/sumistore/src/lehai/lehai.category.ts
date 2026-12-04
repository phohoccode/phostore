import { stripTgEmojiMarkup, type LehaiBuyerProduct } from './lehai.schema.js';

export type LehaiCategory = Readonly<{
  id: string;
  name: string;
}>;

const DEFAULT_CATEGORY: LehaiCategory = {
  id: 'other',
  name: 'Sản phẩm khác',
};

const AUTOMATION_TOOL_CATEGORY: LehaiCategory = {
  id: 'automation_tools',
  name: 'Công cụ tự động hóa',
};

/**
 * Known Telegram custom emoji IDs observed on LeHai Premium Buyer API.
 * Used as secondary fallback when a product's slug/title is renamed or abbreviated.
 */
const EMOJI_ID_CATEGORIES: Readonly<Record<string, LehaiCategory>> = {
  '5310259124817134249': { id: 'chatgpt', name: 'ChatGPT' },
  '5321197740800120767': { id: 'gemini', name: 'Gemini' },
  '5364339557712020484': { id: 'capcut', name: 'CapCut' },
  '5879982576671657703': { id: 'canva', name: 'Canva' },
  '5364199932620194408': { id: 'notion', name: 'Notion' },
  '5233376087777501917': { id: 'grok', name: 'Grok' },
  '5319288443153445517': { id: 'grok', name: 'Grok' },
  '5879737140765527783': { id: 'microsoft_365', name: 'Microsoft 365' },
  '5321505140199418151': { id: 'youtube', name: 'YouTube' },
  '5879495415711142059': { id: 'duolingo', name: 'Duolingo' },
  '6323518738318502361': { id: 'locket', name: 'Locket' },
  '5882148571628704558': { id: 'linkedin', name: 'LinkedIn' },
  '5321447183910716259': { id: 'muse_ai', name: 'Muse AI' },
  '5877576553172308576': { id: 'netflix', name: 'Netflix' },
  '5877207959078964759': { id: 'hotmail', name: 'Hotmail' },
  '5877651964208091297': AUTOMATION_TOOL_CATEGORY,
  '5330237710655306682': AUTOMATION_TOOL_CATEGORY,
};

type KeywordRule = Readonly<{
  category: LehaiCategory;
  pattern: RegExp;
}>;

/** Ordered keyword rules aligned with canonical PhoStore category display names. */
const KEYWORD_RULES: readonly KeywordRule[] = [
  {
    category: { id: 'chatgpt', name: 'ChatGPT' },
    pattern: /\b(?:chatgpt|gpt|codex|openai)\b|gptap|chatgpt/i,
  },
  {
    category: { id: 'gemini', name: 'Gemini' },
    pattern: /\b(?:gemini|gg\s*pro|gg\s*plus|cdk_xiaomi|google\s*ai)\b|gemini/i,
  },
  {
    category: { id: 'capcut', name: 'CapCut' },
    pattern: /capcut/i,
  },
  {
    category: { id: 'canva', name: 'Canva' },
    pattern: /canva/i,
  },
  {
    category: { id: 'notion', name: 'Notion' },
    pattern: /notion/i,
  },
  {
    category: { id: 'grok', name: 'Grok' },
    pattern: /grok/i,
  },
  {
    category: { id: 'cursor', name: 'Cursor' },
    pattern: /cursor/i,
  },
  {
    category: { id: 'claude', name: 'Claude' },
    pattern: /\b(?:claude|anthropic)\b/i,
  },
  {
    category: { id: 'microsoft_365', name: 'Microsoft 365' },
    pattern: /m365|office\s*365|microsoft\s*365/i,
  },
  {
    category: { id: 'youtube', name: 'YouTube' },
    pattern: /\b(?:youtube|ytb)\b|ytb_/i,
  },
  {
    category: { id: 'duolingo', name: 'Duolingo' },
    pattern: /duolingo/i,
  },
  {
    category: { id: 'locket', name: 'Locket' },
    pattern: /locket/i,
  },
  {
    category: { id: 'linkedin', name: 'LinkedIn' },
    pattern: /linkedin/i,
  },
  {
    category: { id: 'muse_ai', name: 'Muse AI' },
    pattern: /muse\s*ai|museai/i,
  },
  {
    category: { id: 'netflix', name: 'Netflix' },
    pattern: /netflix/i,
  },
  {
    category: { id: 'hotmail', name: 'Hotmail' },
    pattern: /hotmail|outlook/i,
  },
  {
    category: { id: 'spotify', name: 'Spotify' },
    pattern: /spotify/i,
  },
  {
    category: { id: 'figma', name: 'Figma' },
    pattern: /\bfigma\b/i,
  },
  {
    category: { id: 'adobe', name: 'Adobe' },
    pattern: /\badobe\b/i,
  },
  {
    category: { id: 'perplexity', name: 'Perplexity' },
    pattern: /perplexity/i,
  },
  {
    category: { id: 'elevenlabs', name: 'ElevenLabs' },
    pattern: /elevenlabs/i,
  },
  {
    category: { id: 'runway', name: 'Runway' },
    pattern: /\brunway\b/i,
  },
  {
    category: { id: 'kling', name: 'Kling' },
    pattern: /\bkling\b/i,
  },
  {
    category: { id: 'suno', name: 'Suno' },
    pattern: /\bsuno\b/i,
  },
  {
    category: { id: 'grammarly', name: 'Grammarly' },
    pattern: /grammarly/i,
  },
  {
    category: { id: 'icloud', name: 'iCloud' },
    pattern: /icloud/i,
  },
  {
    category: { id: 'discord_nitro', name: 'Discord Nitro' },
    pattern: /\bdiscord\b/i,
  },
  {
    category: { id: 'zoom', name: 'Zoom' },
    pattern: /\bzoom\b/i,
  },
  {
    category: { id: 'tiktok', name: 'TikTok' },
    pattern: /tiktok/i,
  },
  {
    category: { id: 'gmail', name: 'Gmail' },
    pattern: /\bgmail\b/i,
  },
  {
    category: { id: 'nordvpn', name: 'NordVPN' },
    pattern: /nordvpn/i,
  },
  {
    category: { id: 'surfshark', name: 'Surfshark' },
    pattern: /surfshark/i,
  },
  {
    category: { id: 'expressvpn', name: 'ExpressVPN' },
    pattern: /expressvpn/i,
  },
  {
    category: { id: 'hma', name: 'HMA' },
    pattern: /\bhma\b/i,
  },
  {
    category: { id: 'veo_4', name: 'Veo 4' },
    pattern: /\bveo\s*[34]?\b/i,
  },
  {
    category: { id: 'heygen', name: 'HeyGen' },
    pattern: /heygen/i,
  },
  {
    category: { id: 'dreamina', name: 'Dreamina' },
    pattern: /dreamina/i,
  },
  {
    category: { id: 'gamma_ai', name: 'Gamma AI' },
    pattern: /\bgamma\b/i,
  },
  {
    category: { id: 'manus', name: 'Manus' },
    pattern: /\bmanus\b/i,
  },
  {
    category: { id: 'qwen', name: 'Qwen' },
    pattern: /\bqwen\b/i,
  },
  {
    category: { id: 'deepseek', name: 'DeepSeek' },
    pattern: /deepseek/i,
  },
];

function extractTgEmojiId(icon: string | undefined): string | null {
  if (!icon) return null;
  const match = /emoji-id="([0-9]+)"/i.exec(icon);
  return match?.[1] ?? null;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

function isAutomationTool(id: string, normalizedTitle: string): boolean {
  if (/^tool_/i.test(id)) return true;
  return /\b(?:tool|source\s+bot|extractor)\b/i.test(normalizedTitle);
}

/**
 * Deterministic rule-based category classifier for LeHai Premium products.
 * LeHai Buyer API does not publish a category field, so we infer canonical
 * PhoStore categories from purchaseType, product slug, title, and Telegram emoji ID.
 */
export function classifyLehaiCategory(
  product: Pick<LehaiBuyerProduct, '_id' | 'product_name' | 'icon' | 'purchaseType'>,
): LehaiCategory {
  if (product.purchaseType === 'chatgpt_business') {
    return { id: 'chatgpt', name: 'ChatGPT' };
  }

  const cleanTitle = stripTgEmojiMarkup(product.product_name);
  const normalizedTitle = normalizeText(cleanTitle);

  if (isAutomationTool(product._id, normalizedTitle)) {
    return AUTOMATION_TOOL_CATEGORY;
  }

  const corpus = `${product._id.toLowerCase()} ${normalizedTitle}`;
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(corpus)) return rule.category;
  }

  const emojiId = extractTgEmojiId(product.icon);
  if (emojiId && EMOJI_ID_CATEGORIES[emojiId]) {
    return EMOJI_ID_CATEGORIES[emojiId];
  }

  return DEFAULT_CATEGORY;
}
