/** The security headers of https://morituri.maxkroner.de. The web server there has its own copy: whoever needs more changes both. */
export const HEADERS = {
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self' blob: wss://morituri.maxkroner.de", // blob: is how three.js reads pictures out of a .glb, wss: is for old Safaris, which do not count it as 'self'
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self' https://couchgames.maxkroner.de",
  ].join('; '),
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};
