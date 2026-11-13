export function safeAdminRedirect(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return '/admin';
  try {
    const base = 'https://admin.invalid';
    const url = new URL(value, base);
    if (url.origin !== base || /^\/(?:login|admin\/login)(?:\/|$)/i.test(decodeURIComponent(url.pathname))) return '/admin';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/admin';
  }
}
