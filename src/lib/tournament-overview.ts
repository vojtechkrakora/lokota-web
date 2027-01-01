import type { TournamentResults, WinnerSupplement } from './tournament-results.ts';

type Edition = { data: { year: number; draft?: boolean; results: TournamentResults }; body?: string };

export function hasTournamentResults(entry: Edition): boolean {
  if (entry.data.results.length > 0) return true;
  // Older authored editions may keep their results in a Markdown section.
  const heading = /^(#{1,6})[ \t]+Výsledky[ \t]*\r?\n/im.exec(entry.body ?? '');
  if (!heading) return false;
  const nextSection = new RegExp(`^#{1,${heading[1]!.length}}[ \\t]+`, 'm');
  const section = entry.body!.slice(heading.index + heading[0].length).split(nextSection)[0];
  return !!section?.trim();
}

export function latestResultsEdition<T extends Edition>(entries: T[]): T | undefined {
  return entries.filter(entry => !entry.data.draft && hasTournamentResults(entry))
    .sort((a, b) => b.data.year - a.data.year)[0];
}

export const tournamentCategoryLabel = (label: string) => label === 'Amatéři' ? 'Neregistrovaní' : label;
const winnerCategories = ['Muži', 'Ženy', 'Smíšené', 'Neregistrovaní'];
const categoryOrder = (label: string) => {
  const index = winnerCategories.indexOf(tournamentCategoryLabel(label));
  return index < 0 ? winnerCategories.length + 1 : index + 1;
};

export function tournamentWinners(groups: TournamentResults, includeOverall = false, supplements: WinnerSupplement[] = []) {
  type Winner = { label: string; pair: TournamentResults[number]['pairs'][number]; groupId: string; order: number; evidence?: string };
  const source: Winner[] = groups.flatMap(group => {
    if (group.rankingConfirmed === false) return [];
    const categories = group.pairs.filter(pair => pair.category?.position === 1)
      .map(pair => ({ label: pair.category!.label, pair, groupId: group.id, order: categoryOrder(pair.category!.label) }));
    const overall = group.pairs.filter(pair => pair.position === 1)
      .map(pair => ({ label: group.label, pair, groupId: group.id, order: winnerCategories.includes(tournamentCategoryLabel(group.label)) ? categoryOrder(group.label) : 0 }));
    // Both awards may belong to one pair; neither is inferred from pin totals.
    return includeOverall ? [...overall, ...categories] : categories.length ? categories : overall;
  });
  const reviewed = supplements.map(supplement => {
    const group = groups.find(group => group.id === supplement.groupId && group.rankingConfirmed !== false);
    const matches = group?.pairs.filter(pair => pair.position === supplement.position && pair.players.every((player, index) => player.name === supplement.players[index]));
    if (matches?.length !== 1) throw new Error('Invalid tournament winner supplement');
    return { label: supplement.label, pair: matches[0]!, groupId: group!.id, order: categoryOrder(supplement.label), evidence: supplement.evidence };
  });
  // Checked supplements describe the bests for their category, independently of original awards.
  const supplementedLabels = new Set<string>(supplements.map(winner => winner.label));
  const combined = [...source.filter(winner => !supplementedLabels.has(tournamentCategoryLabel(winner.label))), ...reviewed];
  return combined.toSorted((a, b) => a.order - b.order)
    .map(({ order, ...winner }) => ({ ...winner, label: tournamentCategoryLabel(winner.label) }));
}
