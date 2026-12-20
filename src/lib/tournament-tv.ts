import type { TournamentResults } from './tournament-results.ts';

export function televisionStandings(groups: TournamentResults) {
  const pairs = groups.filter(group => group.rankingConfirmed !== false).flatMap(group => group.pairs);
  return ['Muži', 'Ženy', 'Smíšené'].map(label => {
    const category = pairs.filter(pair => pair.category?.label === label)
      .toSorted((a, b) => a.category!.position - b.category!.position);
    return { label, count: category.length, pairs: category.filter(pair => pair.category!.position <= 8) };
  });
}
