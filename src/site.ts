export const site = {
  origin: 'https://ikuzelky.cz',
  name: 'Lokomotiva Tábor', clubName: 'KK Lokomotiva Tábor', clubId: 279,
  apiBase: 'https://kuzelky.cz/api/v1/public', locale: 'cs-CZ', timeZone: 'Europe/Prague',
  clubLogoOrigin: 'https://evidence.kuzelky.cz', clubLogoPath: '/assets/clubs/',
} as const;

export const navigation = [
  ['Novinky', '/novinky/'], ['Zápasy', '/zapasy/'], ['Tabulky', '/tabulky/'],
  ['Žižkova 200', '/zizkova-200/'], ['Klub', '/klub/'],
] as const;

export function publishingContext(env: Record<string, string | undefined>) {
  const provider = env.CF_PAGES_URL;
  const production = env.CF_PAGES === '1' && env.CF_PAGES_BRANCH === 'main';
  const candidate = production ? site.origin : provider || env.SITE_ORIGIN;
  let origin: string | undefined;
  if (candidate) {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password || /^(localhost|127\.|\[::1\])/.test(url.hostname)) {
      throw new Error('SITE_ORIGIN/CF_PAGES_URL must be a public HTTPS origin without a path.');
    }
    origin = url.origin;
  }
  if (env.CF_PAGES && !origin) throw new Error('Pages build requires a verified public origin.');
  // Only a live main Pages build is indexable; local and synthetic output never is.
  return { origin, noindex: !production || env.LOKOTA_BUILD_PROVENANCE !== 'live' };
}
