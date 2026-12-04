import { site } from '../site.ts';

export type PublishingContext = { origin: string | undefined; noindex: boolean };
export type ArticleMetadata = { publicationDate: string; author?: string };

// A production artifact is also served on Pages aliases: host rules protect those copies.
export function indexingFiles(context: PublishingContext) {
  const headers = `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n${context.noindex ? '  X-Robots-Tag: noindex, nofollow\n' : ''}\nhttps://:project.pages.dev/*\n  X-Robots-Tag: noindex, nofollow\n\nhttps://:version.:project.pages.dev/*\n  X-Robots-Tag: noindex, nofollow\n\n/404.html\n  X-Robots-Tag: noindex, nofollow\n\n/sports-manifest.json\n  X-Robots-Tag: noindex\n`;
  // Crawlers must be allowed to read noindex on previews too.
  const robots = `User-agent: *\nAllow: /\n${!context.noindex && context.origin ? `\nSitemap: ${context.origin}/sitemap.xml\n` : ''}`;
  return { headers, robots };
}

export function structuredData({ canonical, title, description, image, logo, article }: {
  canonical: string; title: string; description: string; image: string; logo: string; article?: ArticleMetadata;
}) {
  const organizationId = `${site.origin}/#club`;
  const organization = { '@type': 'SportsOrganization', '@id': organizationId, name: site.clubName, url: site.origin + '/', logo };
  const graph: object[] = [];
  if (new URL(canonical).pathname === '/') graph.push(organization, {
    '@type': 'WebSite', '@id': `${site.origin}/#website`, url: canonical,
    name: site.clubName, alternateName: site.name, inLanguage: site.locale, publisher: { '@id': organizationId },
  });
  if (article) graph.push(organization, {
    '@type': 'NewsArticle', '@id': `${canonical}#article`, url: canonical,
    mainEntityOfPage: canonical, headline: title, description, image: [image],
    datePublished: article.publicationDate, inLanguage: site.locale,
    publisher: { '@id': organizationId },
    ...(article.author ? { author: { '@type': 'Person', name: article.author } } : {}),
  });
  return graph.length ? { '@context': 'https://schema.org', '@graph': graph } : undefined;
}

export function jsonLd(value: unknown) {
  // JSON-LD is inert data, but HTML parsers still recognize a literal </script>.
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}
