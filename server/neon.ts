import hosting from '../vercel.json' with { type: 'json' };

const rule = hosting.rewrites.find((r) => r.source === '/api/data/:path*');
if (!rule) throw new Error('vercel.json does not forward /api/data.');
const data = rule.destination.replace('/:path*', '');

/** Where Neon serves data and sign-in. vercel.json is the one place that names the project,
 * written out in full: Vercel reads it before any setting or code of ours exists. */
export const NEON = { data, auth: data.replace('.apirest.', '.neonauth.').replace(/\/rest\/v1$/, '/auth') };
