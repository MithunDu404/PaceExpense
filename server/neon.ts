/** Where Neon serves data and sign-in. One address gives both: the Data API URL
 * from the Neon console, like https://ep-x.apirest.region.aws.neon.tech/neondb/rest/v1 */
export function neonUrls(value: string | undefined): { data: string; auth: string } {
  const data = value?.trim().replace(/\/+$/, '') ?? '';
  if (/^postgres|@/.test(data)) {
    throw new Error('NEON_DATA_API_URL holds a database password. Use the Data API URL instead, and reset that password in Neon.');
  }
  if (!/^https:\/\/[^/]+\.apirest\.[^/]+\/[^/]+\/rest\/v1$/.test(data)) {
    throw new Error('NEON_DATA_API_URL is missing or is not a Data API URL. Copy it from the Data API page in Neon; it ends in /rest/v1.');
  }
  return { data, auth: data.replace('.apirest.', '.neonauth.').replace(/\/rest\/v1$/, '/auth') };
}
