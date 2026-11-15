/**
 * Return the public Customer origin used for browser redirects.
 *
 * In production Next runs behind a reverse proxy. `request.url` can then
 * contain the container's listen address (for example `0.0.0.0:3000`), which
 * is not a browser reachable URL. The configured public origin is therefore
 * authoritative whenever it is available.
 */
export function customerRedirectUrl(path: string, requestUrl: string): URL {
  const configured = process.env.CUSTOMER_WEB_BASE_URL?.trim();
  if (configured) {
    try {
      const base = new URL(configured);
      if ((base.protocol === 'https:' || base.protocol === 'http:') && !base.username && !base.password) {
        return new URL(path, base.origin);
      }
    } catch {
      // Fall through to the request origin for a safe local/dev fallback.
    }
  }
  return new URL(path, requestUrl);
}
