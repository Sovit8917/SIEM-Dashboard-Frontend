const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
let origin = 'http://localhost:4000';
try { origin = new URL(api).origin; } catch {}
const ws = origin.replace(/^http/, 'ws');

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Content-Security-Policy', value: `default-src 'self'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ${origin} ${ws}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` },
      ],
    }];
  },
};
