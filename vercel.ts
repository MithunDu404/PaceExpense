import { neonUrls } from './server/neon';

const { data, auth } = neonUrls(process.env.NEON_DATA_API_URL);

// Sign-in and data go through this site's own address: Safari drops the sign-in
// cookie when it comes from another one.
export const config = {
  framework: 'vite',
  buildCommand: 'npm run build:cloud',
  outputDirectory: 'dist-cloud',
  // Singapore, beside the database.
  regions: ['sin1'],
  rewrites: [
    { source: '/api/auth/:path*', destination: `${auth}/:path*` },
    { source: '/api/data/:path*', destination: `${data}/:path*` },
    { source: '/((?!api/|assets/).*)', destination: '/index.html' },
  ],
  headers: [
    {
      source: '/assets/(.*)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    },
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
      ],
    },
  ],
};
