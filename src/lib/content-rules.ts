import { z } from 'astro/zod';
import { calendarDate } from './sports.ts';
import { pragueClock } from './dates.ts';
import { tournamentResults, winnerSupplement } from './tournament-results.ts';

const text = z.string().trim().min(1);
const alt = z.string().trim().min(3, 'Describe the image meaningfully');
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).refine(v => !['strana', 'archiv'].includes(v), 'Reserved route');
export function contentSchemas<T extends z.ZodType>(image: T, today = pragueClock(new Date()).date) {
  const picture = z.object({ src: image, alt, caption: text.optional() }).strict();
  return {
    news: z.object({ slug, title: text, publicationDate: calendarDate, summary: text, tournamentReport: z.number().int().min(1900).max(9999).optional(), author: text.optional(), cover: picture.optional(), gallery: z.array(picture).default([]), draft: z.boolean().default(false) }).strict()
      .refine(d => d.draft || d.publicationDate <= today, { message: 'Published articles cannot have future dates', path: ['publicationDate'] }),
    tournaments: z.object({ year: z.number().int().min(1900).max(9999), name: text.default('Žižkova 200'), description: text,
      startDate: calendarDate.optional(), endDate: calendarDate.optional(), isCurrent: z.boolean().default(false), archived: z.boolean().default(false), draft: z.boolean().default(false), qualifiesForMcr: z.boolean().optional(),
      notHeldReason: text.optional(),
      resultsAsOf: calendarDate.optional(), completed: z.boolean().default(false), supportedByTown: z.boolean().default(false),
      results: tournamentResults.default([]),
      winnerSupplements: z.array(winnerSupplement).default([]), winnerNote: text.optional(),
      gallery: z.array(picture).default([]), downloads: z.array(z.object({ label: text, path: z.string().regex(/^\/downloads\/(?:[a-zA-Z0-9_/-]|%20)+\.(pdf|csv|xls|xlsx)$/), archived: z.boolean().default(false) }).strict()).default([]),
    }).strict().refine(d => !d.resultsAsOf || d.resultsAsOf <= today && d.results.length > 0, { message: 'Interim results require a nonfuture cutoff and results', path: ['resultsAsOf'] }).refine(d => !d.endDate || !!d.startDate && d.startDate <= d.endDate, { message: 'Date range requires startDate <= endDate', path: ['endDate'] })
      .refine(d => !d.archived || !d.isCurrent, { message: 'An archived edition cannot be current', path: ['isCurrent'] })
      .refine(d => !d.completed || !d.resultsAsOf && d.results.length > 0 && !!d.endDate && d.endDate <= today, { message: 'Completed editions require results, a past end date and no interim cutoff', path: ['completed'] })
      .refine(d => !d.notHeldReason || d.archived && d.results.length === 0 && !d.startDate && !d.endDate, { message: 'A non-held edition must be archived, without results or event dates', path: ['notHeldReason'] })
      .superRefine((d, ctx) => {
        const seen = new Set<string>();
        d.winnerSupplements.forEach((winner, i) => {
          const group = d.results.find(group => group.id === winner.groupId && group.rankingConfirmed !== false);
          const matches = group?.pairs.filter(pair => pair.position === winner.position && pair.players.every((player, index) => player.name === winner.players[index]));
          if (matches?.length !== 1) ctx.addIssue({ code: 'custom', message: 'Supplement must identify exactly one confirmed pair by group, position and both source names', path: ['winnerSupplements', i] });
          const key = JSON.stringify([winner.label, winner.groupId, winner.position, winner.players]);
          if (seen.has(key)) ctx.addIssue({ code: 'custom', message: 'Duplicate winner supplement', path: ['winnerSupplements', i] });
          seen.add(key);
        });
      }),
    club: z.object({ page: z.enum(['klub', 'historie', 'kontakt', 'herna']), title: text, summary: text, gallery: z.array(picture).default([]) }).strict(),
  };
}

export const isPublished = <T extends { data: { draft?: boolean } }>(entry: T) => !entry.data.draft;
export function currentEdition<T extends { data: { year: number; isCurrent: boolean; archived?: boolean; draft?: boolean } }>(editions: T[]) {
  const published = editions.filter(isPublished).filter(e => !e.data.archived);
  const marked = published.filter(e => e.data.isCurrent);
  if (marked.length > 1) throw new Error('Only one published tournament edition may be current');
  return marked[0] ?? published.sort((a, b) => b.data.year - a.data.year)[0];
}
export function uniqueValues(values: (string | number)[], label: string) {
  if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}`);
}
