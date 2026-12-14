import hosting from '../vercel.json' with { type: 'json' };

const forwarded = (path: string) => {
  const rule = hosting.rewrites.find((r) => r.source === `${path}/:path*`);
  if (!rule) throw new Error(`vercel.json does not forward ${path}.`);
  return rule.destination.replace('/:path*', '');
};

/** Where Neon serves sign-in and data. vercel.json is the one place that names them,
 * written out in full: Vercel reads it before any setting or code of ours exists. */
export const NEON = { auth: forwarded('/api/auth'), data: forwarded('/api/data') };
