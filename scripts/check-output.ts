import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishingContext, site } from '../src/site.ts';
import { indexingFiles } from '../src/lib/seo.ts';
import { validateContent } from './check-content.ts';
import { manifestSchema } from '../src/lib/sports-refresh.ts';

export async function checkOutput(directory: string, provenance: 'live' | 'fixture') {
  const root = resolve(directory);
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => resolve(f.parentPath, f.name));
  if (files.length > 20_000) throw new Error('Pages output exceeds 20,000 files');
  for (const file of files) if (statSync(file).size > 25 * 1024 * 1024) throw new Error(`Pages asset exceeds 25 MiB: ${relative(root, file)}`);
  const html = new Map(files.filter(f => extname(f) === '.html').map(f => [f, readFileSync(f, 'utf8')]));
  const ids = new Map<string, Set<string>>();
  for (const [file, body] of html) {
    const values = [...body.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]!);
    if (new Set(values).size !== values.length) throw new Error(`Duplicate HTML id: ${relative(root, file)}`);
    ids.set(file, new Set(values));
  }
  const context = publishingContext({ ...process.env, LOKOTA_BUILD_PROVENANCE: provenance });
  const { origin } = context;
  const policy = indexingFiles(context);
  if (readFileSync(resolve(root, 'robots.txt'), 'utf8') !== policy.robots || readFileSync(resolve(root, '_headers'), 'utf8') !== policy.headers) throw new Error('Generated indexing files contradict publishing context');
  const publicBase = origin ?? 'https://local-check.invalid';
  const routeFile = (path: string) => resolve(root, `.${decodeURIComponent(path.endsWith('/') ? `${path}index.html` : path)}`);
  const assertLink = (source: string, href: string) => {
    if (!href || /^(mailto:|tel:)/i.test(href)) return;
    if (/^(data:)/i.test(href)) return;
    const sourceRoute = `/${relative(root, source).replace(/index\.html$/, '')}`;
    const url = new URL(href.replaceAll('&amp;', '&'), new URL(sourceRoute, publicBase));
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error(`Unsupported link protocol in ${sourceRoute}`);
    if (url.origin !== publicBase) return;
    const file = routeFile(url.pathname);
    if (!file.startsWith(`${root}/`) || !existsSync(file) || !statSync(file).isFile()) throw new Error(`Broken local reference in ${sourceRoute}: ${href}`);
    if (url.hash && html.has(file) && !ids.get(file)!.has(decodeURIComponent(url.hash.slice(1)))) throw new Error(`Missing anchor in ${sourceRoute}: ${href}`);
  };
  for (const route of ['/', '/novinky/', '/zapasy/', '/tabulky/', '/zizkova-200/', '/zizkova-200/archiv/', '/klub/', '/historie/', '/kontakt/', '/herna/', '/404.html']) {
    if (!html.has(routeFile(route))) throw new Error(`Required route missing: ${route}`);
  }
  const content = validateContent();
  for (const [file, body] of html) {
    if (!body.includes(`data-sports-provenance="${provenance}"`)) throw new Error('Sports provenance mismatch in output');
    const favicon = body.match(/<link\b[^>]*rel="icon"[^>]*href="([^"]+)"/)?.[1];
    if (!favicon?.startsWith('/')) throw new Error(`Missing local favicon: ${relative(root, file)}`);
    if (!body.includes('<html lang="cs"') || !/<title>[^<]+<\/title>/.test(body) || !/name="description" content="[^"]+"/.test(body)) throw new Error(`Missing Czech metadata: ${relative(root, file)}`);
    const route = `/${relative(root, file).replace(/index\.html$/, '')}`;
    const unindexed = route === '/404.html' || route === '/zizkova-200/tv/';
    const robots = body.match(/name="robots" content="([^"]+)"/)?.[1];
    if (context.noindex || unindexed ? robots !== 'noindex, nofollow' : !!robots) throw new Error(`Incorrect indexing metadata: ${route}`);
    const canonical = body.match(/rel="canonical" href="([^"]+)"/)?.[1];
    if (canonical !== (origin && !unindexed ? new URL(route, origin).href : undefined)) throw new Error(`Canonical does not match route/context: ${route}`);
    const ogUrl = body.match(/property="og:url" content="([^"]+)"/)?.[1];
    if (ogUrl !== canonical) throw new Error(`Social URL does not match canonical: ${route}`);
    if (origin) {
      const image = body.match(/property="og:image" content="([^"]+)"/)?.[1];
      if (!image?.startsWith(`${origin}/_astro/`)) throw new Error(`Missing optimized social image: ${route}`);
      assertLink(file, image);
    }
    const structured = [...body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    const isArticle = /^\/novinky\/[^/]+\/$/.test(route) && route !== '/novinky/strana/' && route !== '/novinky/archiv/';
    if (canonical && (route === '/' || isArticle)) {
      if (structured.length !== 1) throw new Error(`Missing structured metadata: ${route}`);
      const data = JSON.parse(structured[0]![1]!);
      if (data['@context'] !== 'https://schema.org' || !Array.isArray(data['@graph'])) throw new Error('Invalid structured metadata');
      const organization = data['@graph'].find((n: Record<string, unknown>) => n['@type'] === 'SportsOrganization');
      if (organization?.name !== site.clubName || organization?.url !== `${site.origin}/`) throw new Error('Incorrect structured club identity');
      assertLink(file, organization.logo);
      const entry = data['@graph'].find((n: Record<string, unknown>) => n['@type'] === (isArticle ? 'NewsArticle' : 'WebSite'));
      if (entry?.url !== canonical || (isArticle && (!entry.datePublished || !entry.headline || entry.mainEntityOfPage !== canonical))) throw new Error(`Incorrect structured page metadata: ${route}`);
      if (isArticle) {
        const source = content.news.find(n => route === `/novinky/${n.data.slug}/`);
        if (!source || entry.headline !== source.data.title || entry.description !== source.data.summary || entry.datePublished !== source.data.publicationDate || entry.author?.name !== source.data.author || 'dateModified' in entry) throw new Error(`Structured article facts differ from source: ${route}`);
        for (const image of entry.image) assertLink(file, image);
      }
    }
    for (const m of body.matchAll(/\b(?:href|src)="([^"]+)"/g)) assertLink(file, m[1]!);
    for (const m of body.matchAll(/\bsrcset="([^"]+)"/g)) for (const part of m[1]!.split(',')) assertLink(file, part.trim().split(/\s+/)[0]!);
  }
  const manifestPath = resolve(root, 'sports-manifest.json');
  const manifestInput = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifestInput.provenance !== provenance) throw new Error('Runtime manifest provenance mismatch');
  // Explicit offline output is never served by the production runtime endpoint.
  const manifest = manifestSchema.parse({ ...manifestInput, provenance: 'live' });
  const newsKeys = content.news.filter(e => !e.data.draft).map(e => `news-${e.data.slug}`).sort();
  if (JSON.stringify(manifest.news.map(e => e.key).sort()) !== JSON.stringify(newsKeys)) throw new Error('Runtime manifest must contain exactly published news');
  for (const asset of [...Object.values(manifest.logos), ...Object.values(manifest.covers).map(c => c.src)]) assertLink(manifestPath, asset);
  const routes = JSON.parse(readFileSync(resolve(root, '_routes.json'), 'utf8'));
  if (JSON.stringify(routes) !== JSON.stringify({ version: 1, include: ['/api/sports'], exclude: [] })) throw new Error('Functions must run only on the sports endpoint');
  for (const entry of content.news.filter(e => e.data.draft)) if (existsSync(routeFile(`/novinky/${entry.data.slug}/`))) throw new Error(`Draft article published: ${entry.data.slug}`);
  for (const entry of content.tournaments.filter(e => e.data.draft)) if (existsSync(routeFile(`/zizkova-200/${entry.data.year}/`))) throw new Error(`Draft edition published: ${entry.data.year}`);
  const sitemap = readFileSync(resolve(root, 'sitemap.xml'), 'utf8');
  for (const entry of content.news.filter(e => e.data.draft)) if (sitemap.includes(`/novinky/${entry.data.slug}/`)) throw new Error('Draft in sitemap');
  for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) assertLink(resolve(root, 'index.html'), match[1]!);
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]!).sort();
  const expectedLocations = context.noindex ? [] : [...html.keys()].filter(f => !f.endsWith('/404.html') && !f.endsWith('/zizkova-200/tv/index.html')).map(f => new URL(`/${relative(root, f).replace(/index\.html$/, '')}`, origin).href).sort();
  if (JSON.stringify(locations) !== JSON.stringify(expectedLocations)) throw new Error('Sitemap must contain exactly the indexable public routes');
  if (provenance === 'live' && [...html.values()].some(body => body.includes('TESTOVACÍ SPORTOVNÍ DATA'))) throw new Error('Fixture data in release output');
  console.log(`Output valid (${provenance}): ${html.size} HTML pages, ${files.length} files; local links, anchors, assets, metadata and drafts checked.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await checkOutput(process.argv[2] ?? 'dist', 'live');
