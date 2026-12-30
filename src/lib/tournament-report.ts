import type { TournamentResults } from './tournament-results.ts';
export const personKey = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('cs').trim().split(/\s+/).sort().join(' ');
interface People { aliases: Record<string, string>; women: string[]; men: string[]; unregistered?: string[]; }
export function tournamentReport(groups: TournamentResults, people: People) {
  const aliases = new Map(Object.entries(people.aliases).map(([a,b]) => [personKey(a), personKey(b)]));
  const identity = (name: string) => aliases.get(personKey(name)) ?? personKey(name);
  const women = new Set(people.women.map(identity));
  const men = new Set(people.men.map(identity));
  const category = (name: string) => {
    const key = identity(name);
    if (women.has(key) === men.has(key)) throw new Error(`Unknown or conflicting individual category: ${name}`);
    return women.has(key) ? 'Ženy' : 'Muži';
  };
  const pairs = groups.flatMap(g => g.pairs).toSorted((a,b) => a.position-b.position);
  const starts = pairs.flatMap(pair => pair.players.map(player => ({ ...player, category: category(player.name), pairPosition: pair.position })));
  const individuals = starts.toSorted((a,b) => b.total-a.total || b.spares-a.spares || a.errors-b.errors || a.pairPosition-b.pairPosition);
  const categories = ['Muži','Ženy','Smíšené'].map(label => ({ label, pairs: pairs.filter(p => p.category?.label===label).toSorted((a,b) => a.category!.position-b.category!.position) }));
  const unregistered = new Set((people.unregistered ?? []).map(identity));
  const unregisteredIndividuals = individuals.filter(p => unregistered.has(identity(p.name)));
  return { unregistered: { pairs: pairs.filter(p => p.players.every(v => unregistered.has(identity(v.name)))), individuals: unregisteredIndividuals, persons: new Set(unregisteredIndividuals.map(p => identity(p.name))).size }, pairs, individuals, categories, persons: new Set(starts.map(p => identity(p.name))).size,
    fulls: pairs.toSorted((a,b) => b.full-a.full || b.total-a.total || a.errors-b.errors || a.position-b.position),
    spares: pairs.toSorted((a,b) => b.spares-a.spares || b.total-a.total || a.errors-b.errors || a.position-b.position) };
}
