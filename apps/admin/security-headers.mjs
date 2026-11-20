/** Baseline is enforced; stricter script rules start in report-only mode for Next hydration. */
export function websiteSecurityHeaders(production = false) {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'" + (production ? '' : " 'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'" + (production ? '' : ' ws: wss:'),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(production ? ['upgrade-insecure-requests'] : []),
  ];
  return [
    { key: 'Content-Security-Policy', value: directives.join('; ') },
    {
      key: 'Content-Security-Policy-Report-Only',
      value: directives
        .map((d) => (d.startsWith('script-src') ? "script-src 'self'" : d))
        .join('; '),
    },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    },
    ...(production ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
  ];
}
