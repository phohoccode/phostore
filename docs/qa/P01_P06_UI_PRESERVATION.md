# P01–P06 UI preservation

The audit fixes are logic-only. They add request headers, server-side CSRF gates, a pure token comparison helper, and a Hook dependency cleanup. No CSS/Tailwind class, design token, font, spacing scale, card/table layout, icon system, animation, responsive rule or navigation behavior was intentionally redesigned.

Checkout and cart components keep the existing Gemini markup and visual states; they only pass the already available session CSRF token to the API client. The order detail effect keeps the same 3-second polling behavior and rendered markup.

No before/after screenshot is claimed because the browser automation host was unavailable. The workspace contained separate uncommitted UI edits outside this audit batch; they were preserved and not reverted. Those edits are not attributed to this audit.

