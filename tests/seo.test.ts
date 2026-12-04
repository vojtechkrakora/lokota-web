import test from 'node:test';
import assert from 'node:assert/strict';
import { publishingContext, site } from '../src/site.ts';
import { indexingFiles, structuredData, jsonLd } from '../src/lib/seo.ts';

const main = { CF_PAGES: '1', CF_PAGES_BRANCH: 'main', CF_PAGES_URL: 'https://hash.lokota-web.pages.dev', LOKOTA_BUILD_PROVENANCE: 'live' };

test('only live main Pages builds can enable indexing and never use a stale provider canonical', () => {
  for (const SITE_ORIGIN of [undefined, 'https://lokota-web.pages.dev', 'https://obsolete.invalid']) {
    assert.deepEqual(publishingContext({ ...main, SITE_ORIGIN }), { origin: site.origin, noindex: false });
  }
  for (const env of [{}, { SITE_ORIGIN: site.origin }, { ...main, CF_PAGES: undefined }, { ...main, LOKOTA_BUILD_PROVENANCE: undefined }, { ...main, LOKOTA_BUILD_PROVENANCE: 'fixture' }, { ...main, CF_PAGES_BRANCH: 'feature', SITE_ORIGIN: site.origin }, { ...main, CF_PAGES_BRANCH: undefined }]) {
    assert.equal(publishingContext(env).noindex, true);
  }
  assert.equal(publishingContext({ ...main, CF_PAGES_BRANCH: 'feature', SITE_ORIGIN: site.origin }).origin, main.CF_PAGES_URL);
  for (const value of ['http://example.cz', 'https://localhost', 'https://127.0.0.1', 'https://example.cz/path', 'https://user:secret@example.cz', 'https://example.cz/?query=1', 'https://example.cz/#hash']) {
    assert.throws(() => publishingContext({ SITE_ORIGIN: value }));
  }
  assert.throws(() => publishingContext({ CF_PAGES: '1' }));
});

test('crawler policy allows reading noindex and protects stable and versioned provider aliases', () => {
  const production = indexingFiles(publishingContext(main));
  assert.match(production.robots, /Allow: \/\n/);
  assert.match(production.robots, /Sitemap: https:\/\/ikuzelky.cz\/sitemap.xml/);
  assert.doesNotMatch(production.robots, /Disallow:/);
  const general = production.headers.split('\n\n')[0]!;
  assert.doesNotMatch(general, /noindex/);
  for (const host of ['https://:project.pages.dev/*', 'https://:version.:project.pages.dev/*', '/404.html']) {
    assert.ok(production.headers.includes(`${host}\n  X-Robots-Tag: noindex, nofollow`));
  }
  const preview = indexingFiles(publishingContext({ ...main, CF_PAGES_BRANCH: 'feature' }));
  assert.doesNotMatch(preview.robots, /Sitemap:|Disallow:/);
  assert.match(preview.headers.split('\n\n')[0]!, /X-Robots-Tag: noindex, nofollow/);
});

test('structured metadata uses actual article facts and safely escapes script-ending content', () => {
  const fields = { canonical: `${site.origin}/`, title: 'Kuželky v Táboře', description: 'Klubové zprávy', image: `${site.origin}/_astro/cover.webp`, logo: `${site.origin}/_astro/logo.png` };
  const home = structuredData(fields)!;
  assert.deepEqual(home['@graph'].map(n => (n as Record<string, unknown>)['@type']), ['SportsOrganization', 'WebSite']);
  assert.equal(structuredData({ ...fields, canonical: `${site.origin}/zapasy/` }), undefined);
  const maliciousTitle = 'Výsledek </script><script>alert(1)</script>';
  const data = structuredData({ ...fields, title: maliciousTitle, canonical: `${site.origin}/novinky/report/`, article: { publicationDate: '2026-12-01', author: 'Skutečný autor' } })!;
  const article = data['@graph'][1] as Record<string, unknown>;
  assert.equal(article.datePublished, '2026-12-01');
  assert.deepEqual(article.author, { '@type': 'Person', name: 'Skutečný autor' });
  assert.ok(!('dateModified' in article));
  const serialized = jsonLd(data);
  assert.ok(!serialized.includes('<'));
  assert.deepEqual(JSON.parse(serialized), data);
  const noAuthor = structuredData({ ...fields, canonical: `${site.origin}/novinky/report/`, article: { publicationDate: '2026-12-01' } })!;
  assert.ok(!('author' in noAuthor['@graph'][1]!));
});
