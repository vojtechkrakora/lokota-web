import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'astro/zod';
import { tournamentResults } from '../src/lib/tournament-results.ts';
import { matchesTournamentPlayers, normalizeTournamentSearch } from '../src/lib/tournament-search.ts';
import { contentSchemas, currentEdition } from '../src/lib/content-rules.ts';
import { validateContent } from '../scripts/check-content.ts';
import { hasTournamentResults, latestResultsEdition, tournamentWinners } from '../src/lib/tournament-overview.ts';
import { televisionStandings } from '../src/lib/tournament-tv.ts';

const pair = {
  position: 1,
  players: [
    { name: 'Testovací hráč', club: 'Zkušební oddíl', full: 600, spares: 300, errors: 5, total: 900 },
    { name: 'Druhý hráč', club: 'Jiný oddíl', full: 580, spares: 280, errors: 8, total: 860 },
  ],
  full: 1180, spares: 580, errors: 13, total: 1760,
};
const group = { id: 'celkove', label: 'Testovací pořadí', pairs: [pair] };
test('TV selects stored category ranks, retaining ties and non-qualifying pairs', () => {
  const rows = [9, 8, 2, 1, 3, 8].map((position, index) => ({
    ...pair, position: index + 10, category: { label: 'Smíšené', position },
    qualificationPosition: index === 0 ? 1 : undefined,
  }));
  const input = tournamentResults.parse([{ ...group, pairs: rows }, {
    ...group, id: 'unconfirmed', rankingConfirmed: false,
    pairs: [{ ...pair, category: { label: 'Muži', position: 1 } }],
  }]);
  const before = structuredClone(input);
  const result = televisionStandings(input);
  assert.deepEqual(result.map(c => [c.label, c.count]), [['Muži', 0], ['Ženy', 0], ['Smíšené', 6]]);
  assert.deepEqual(result[2]!.pairs.map(p => p.category!.position), [1, 2, 3, 8, 8]);
  assert.equal(result[2]!.pairs[3], input[0]!.pairs[1]);
  assert.deepEqual(input, before);
  assert.ok(televisionStandings([]).every(c => c.count === 0 && c.pairs.length === 0));
});

test('structured results validate complete pair arithmetic while preserving printed ties and repeats', () => {
  assert.equal(tournamentResults.parse([group])[0]!.pairs.length, 1);
  assert.equal(tournamentResults.parse([{ ...group, pairs: [pair, { ...pair, note: 'Opakované místo ve zdroji.' }] }])[0]!.pairs.length, 2);
  for (const change of [
    { total: 0 }, { full: 1 }, { spares: 1 }, { errors: 1 }, { position: 0 },
    { players: [pair.players[0]] }, { players: [...pair.players, pair.players[0]] },
    { players: [{ ...pair.players[0], total: 901 }, pair.players[1]] },
    { players: [{ ...pair.players[0], name: '' }, pair.players[1]] },
    { players: [{ ...pair.players[0], errors: -1 }, pair.players[1]] },
    { category: { label: 'Ženy', position: 0 } }, { internalRegistration: 'Not part of content' },
  ]) assert.equal(tournamentResults.safeParse([{ ...group, pairs: [{ ...pair, ...change }] }]).success, false, JSON.stringify(change));
  assert.equal(tournamentResults.safeParse([group, group]).success, false);
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [] }]).success, false);
});

test('player search ignores Czech marks, case and name order without matching words across partners', () => {
  const players = ['Hažva Jaroslav KK Slavoj Praha', 'Mašková Blanka TJ Sokol Chýnov'];
  assert.equal(normalizeTournamentSearch('  CHÝNOV\tHaŽva  '), 'chynov hazva');
  for (const query of ['', '   ', 'jaroslav hazva', 'HAŽVA', 'maskova blan', 'chynov blanka', 'slavoj praha', 'sokol']) assert.equal(matchesTournamentPlayers(players, query), true, query);
  for (const query of ['nenalezeno', 'jaroslav blanka', 'hazva chynov', 'maskova praha']) assert.equal(matchesTournamentPlayers(players, query), false, query);
});

test('historical-only editions remain in the archive without becoming the current tournament', () => {
  const schema = contentSchemas(z.string()).tournaments;
  const archived = schema.parse({ year: 2025, description: 'Archivní výsledky.', archived: true });
  const announced = schema.parse({ year: 2024, description: 'Test aktuálního ročníku.' });
  assert.deepEqual(announced.results, []);
  assert.equal(currentEdition([{ data: archived }]), undefined);
  assert.equal(currentEdition([{ data: archived }, { data: announced }])?.data.year, 2024);
  assert.equal(schema.safeParse({ ...archived, isCurrent: true }).success, false);
  assert.equal(currentEdition([{ data: { ...announced, draft: true } }, { data: archived }]), undefined);
});

test('latest results remain available before the current tournament and support authored Markdown', () => {
  const editions = validateContent().tournaments;
  const order = editions.map(entry => entry.data.year);
  assert.equal(currentEdition(editions)?.data.year, 2026);
  assert.equal(latestResultsEdition(editions)?.data.year, 2026);
  assert.deepEqual(editions.map(entry => entry.data.year), order);
  assert.equal(latestResultsEdition([]), undefined);
  const actual = editions.find(entry => entry.data.year === 2026)!;
  const historical = editions.filter(entry => entry.data.year !== 2026);
  const announced = { ...actual, data: { ...actual.data, results: [] } };
  assert.equal(hasTournamentResults(announced), false);
  assert.equal(hasTournamentResults({ ...announced, body: '## Výsledky\n\n## Propozice\nInformace.' }), false);
  const markdown = { ...announced, body: '## Výsledky\n\n| Dvojice | Celkem |\n| --- | --- |\n| Test | 1800 |\n' };
  assert.equal(latestResultsEdition([...historical, markdown])?.data.year, 2026);
  assert.equal(latestResultsEdition([...historical, { ...markdown, data: { ...markdown.data, draft: true } }])?.data.year, 2025);
  assert.equal(hasTournamentResults({ ...announced, body: '## Výsledky\n\n' }), false);
  assert.equal(hasTournamentResults({ ...announced, body: '## Výsledky\n\n### Muži\n\n| Dvojice | Celkem |\n| --- | --- |\n| Test | 1800 |\n' }), true);
});

test('winner panels use official category or group first places and preserve ties without reranking', () => {
  const editions = validateContent().tournaments;
  const results = (year: number) => editions.find(entry => entry.data.year === year)!.data.results;
  assert.deepEqual(tournamentWinners(results(2025)).map(({ label, pair }) => [label, pair.total]), [['Muži', 2095], ['Ženy', 1845], ['Smíšené', 2031]]);
  assert.deepEqual(tournamentWinners(results(2023)).map(winner => winner.label), ['Muži', 'Ženy', 'Smíšené']);
  assert.deepEqual(tournamentWinners(results(2022)).map(w => [w.label, w.pair.total]), [['Muži', 1993], ['Ženy', 1817], ['Smíšené', 2023]]);
  const valid = tournamentResults.parse([group])[0]!;
  const first = valid.pairs[0]!;
  const tied = { ...first, note: 'Shared first place in source.' };
  assert.deepEqual(tournamentWinners([{ ...valid, pairs: [first, tied, { ...first, position: 2 }] }]).map(winner => winner.pair), [first, tied]);
  assert.equal(tournamentWinners([...results(2025), valid]).length, 4);
  assert.deepEqual(tournamentWinners([]), []);
  assert.deepEqual(tournamentWinners([{ ...valid, rankingConfirmed: false }]), []);
});

test('supplied archive retains every start, category and documented source discrepancy', () => {
  const editions = validateContent().tournaments;
  const results = (year: number) => editions.find(e => e.data.year === year)!.data.results;
  const pairs = (year: number) => results(year).flatMap(g => g.pairs);
  assert.deepEqual([2022, 2023, 2025].map(y => pairs(y).length), [63, 65, 91]);
  assert.deepEqual(results(2023).map(g => [g.label, g.pairs.length]), [['Muži', 46], ['Ženy', 3], ['Smíšené', 16]]);
  assert.deepEqual(['Muži', 'Ženy', 'Smíšené'].map(label => pairs(2025).filter(p => p.category?.label === label).length), [54, 11, 26]);
  assert.equal(pairs(2022)[0]!.total, 2023);
  assert.equal(pairs(2023)[0]!.total, 2051);
  assert.equal(pairs(2025)[0]!.total, 2095);
  assert.equal(pairs(2022)[49]!.position, 50);
  assert.equal(pairs(2022)[49]!.note, undefined);
  assert.deepEqual(['Muži', 'Ženy', 'Smíšené'].map(label => pairs(2022).filter(p => p.category?.label === label).length), [47, 3, 13]);
  const conflict = pairs(2025).find(p => p.position === 83)!;
  assert.equal(conflict.players[1].errors, 20); assert.equal(conflict.errors, 38);
  assert.match(conflict.note!, /15 a 33/);
  assert.equal(conflict.category?.position, 9);
  const repeated = pairs(2025).filter(p => matchesTournamentPlayers(p.players.map(p => `${p.name} ${p.club}`), 'jaroslav hazva'));
  assert.ok(repeated.length > 1);
  assert.ok(repeated.every(p => p.players.length === 2));
  for (const e of editions.filter(e => [2022, 2023, 2025].includes(e.data.year))) {
    assert.equal(e.data.archived, true); assert.equal(e.data.qualifiesForMcr, undefined);
  }
});

test('original arithmetic discrepancies require a separate explicit source explanation', () => {
  const inconsistent = { ...pair, players: [{ ...pair.players[0], full: 601 }, pair.players[1]] };
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [inconsistent] }]).success, false);
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [{ ...inconsistent, note: 'Ordinary annotation.' }] }]).success, false);
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [{ ...inconsistent, sourceArithmeticNote: ' ' }] }]).success, false);
  const documented = { ...inconsistent, sourceArithmeticNote: 'Original source prints 601 + 300 = 900; pair aggregates retained as printed.' };
  assert.equal(tournamentResults.parse([{ ...group, pairs: [documented] }])[0]!.pairs[0]!.players[0].full, 601);
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [{ ...documented, total: -1 }] }]).success, false);
});

test('spreadsheet archive keeps checked editions, incomplete entries and source conflicts distinct', () => {
  const editions = validateContent().tournaments;
  const expected = [[2004,39],[2005,53],[2006,55],[2007,59],[2008,69],[2009,65],[2010,82],[2011,94],[2012,78],[2013,100],[2014,91],[2015,70],[2016,76],[2017,64],[2018,62],[2019,57],[2024,75]];
  for (const [year,count] of expected) {
    const entry = editions.find(e => e.data.year === year)!;
    assert.equal(entry.data.archived, true);
    assert.equal(entry.data.results.flatMap(g => g.pairs).length, count);
    assert.ok(entry.data.downloads.some(d => /\.xlsx?$/.test(d.path)));
    assert.ok(entry.data.results.every(g => g.pairs.every(p => p.players.every(pl => pl.name !== 'nikdo'))));
  }
  const notHeld = editions.find(e => e.data.year === 2021)!;
  assert.equal(notHeld.data.results.length, 0);
  assert.match(notHeld.data.notHeldReason!, /covid/i);
  assert.equal(hasTournamentResults(notHeld), false);
  assert.equal(currentEdition(editions)?.data.year, 2026);
  assert.equal(latestResultsEdition(editions)?.data.year, 2026);
  const partial = editions.find(e => e.data.year === 2008)!;
  assert.match(partial.body, /Bervida Luboš/);
  assert.equal(partial.data.results[0]!.rankingConfirmed, true);
  assert.deepEqual(tournamentWinners(partial.data.results,true).map(w=>[w.label,w.pair.total]), [['Celkové pořadí dvojic',1896],['Ženy',1728],['Smíšené',1710],['Neregistrovaní',1636]]);
  assert.equal(partial.data.results.flatMap(g => g.pairs).some(p => p.players.some(pl => pl.name === 'Bervida Luboš')), false);
  assert.match(editions.find(e => e.data.year === 2011)!.body, /95\. \| Krčmová Iva/);
  const sourceErrors = editions.flatMap(e => e.data.results.flatMap(g => g.pairs)).filter(p => p.sourceArithmeticNote);
  assert.equal(sourceErrors.length, 5);
});

test('complete honours include overall and category awards independently without inferring missing winners', () => {
  const editions = validateContent().tournaments;
  const results = (year: number) => editions.find(e => e.data.year === year)!.data.results;
  const oldAwards = tournamentWinners(results(2006), true);
  assert.deepEqual(oldAwards.map(w=>[w.label,w.pair.total]), [['Celkové pořadí dvojic',1877],['Ženy',1712],['Neregistrovaní',1559]]);
  assert.deepEqual(oldAwards[0]!.pair.players.map(p=>p.name), ['Dvořák Jiří','Petrů Pavel']);
  assert.ok(!oldAwards.some(w=>w.label==='Muži'), 'Do not infer a separate male category from overall winners');
  const awards = tournamentWinners(results(2025), true);
  assert.deepEqual(awards.map(w => [w.label, w.pair.total]), [
    ['Celkové pořadí dvojic', 2095], ['Muži', 2095], ['Ženy', 1845], ['Smíšené', 2031],
  ]);
  assert.equal(awards[0]!.pair, awards[1]!.pair, 'Same pair retains both distinct source awards');
  assert.deepEqual(tournamentWinners(results(2023), true).map(w => w.label), ['Muži', 'Ženy', 'Smíšené']);
  for (const year of [2021]) assert.deepEqual(tournamentWinners(results(year), true), []);
  const tied = tournamentResults.parse([{ ...group, pairs: [
    { ...pair, category: { label: 'Muži', position: 1 } },
    { ...pair, category: { label: 'Muži', position: 1 }, note: 'Shared source first place.' },
    { ...pair, position: 2, total: 1760, category: { label: 'Muži', position: 2 } },
  ] }]);
  assert.equal(tournamentWinners(tied, true).length, 4, 'Retain both shared overall and category first places');
});


test('non-held editions require a reason and cannot advertise results or event dates', () => {
  const schema = contentSchemas(z.string()).tournaments;
  const notHeld = { year: 2021, description: 'Turnaj se nekonal.', archived: true, notHeldReason: 'Kvůli covidu.' };
  assert.equal(schema.safeParse(notHeld).success, true);
  for (const change of [
    { notHeldReason: ' ' }, { archived: false }, { isCurrent: true },
    { startDate: '2021-12-01' }, { startDate: '2021-12-01', endDate: '2021-12-20' },
    { results: [group] },
  ]) assert.equal(schema.safeParse({ ...notHeld, ...change }).success, false, JSON.stringify(change));
});

test('confirmed 2022 categories keep all three women pairs without duplicating starts in 2021', () => {
  const editions = validateContent().tournaments;
  const corrected = editions.find(e => e.data.year === 2022)!;
  const women = corrected.data.results.flatMap(g => g.pairs).filter(p => p.category?.label === 'Ženy');
  assert.deepEqual(women.map(p => [p.position, p.category!.position, p.players.map(pl => pl.name), p.total]), [
    [23, 1, ['Somolíková Emilie', 'Václavková Eva'], 1817],
    [53, 2, ['Kroupová Gabriela', 'Kroupová Nikola'], 1634],
    [60, 3, ['Šimková Jitka', 'Frdlíková Jaroslava'], 1526],
  ]);
  assert.ok(corrected.data.downloads.some(d => d.path === '/downloads/Zapis-zizkovka-2022_v2.xlsx'));
  assert.equal(corrected.data.startDate, undefined, 'Stale spreadsheet dates do not define event dates');
  const notHeld = editions.find(e => e.data.year === 2021)!;
  assert.deepEqual(tournamentWinners(notHeld.data.results, true), []);
  assert.equal(notHeld.data.results.length, 0);
  assert.match(notHeld.body, /2022/);
  assert.equal(tournamentWinners(corrected.data.results, true).length, 4);
});


test('completed results retain all starts, category and qualification ranks and reject contradictory status', () => {
  const entries = validateContent().tournaments;
  const current = entries.find(e => e.data.year === 2026)!;
  const pairs = current.data.results.flatMap(g => g.pairs);
  assert.equal(current.data.completed, true);
  assert.equal(current.data.resultsAsOf, undefined);
  assert.equal(current.data.archived, false);
  assert.ok(pairs.length > 0);
  assert.deepEqual(pairs.map(p => p.position), pairs.map((_, i) => i + 1));
  assert.deepEqual(pairs, pairs.toSorted((a, b) => b.total - a.total || b.spares - a.spares || a.errors - b.errors));
  for (const label of ['Muži', 'Ženy', 'Smíšené']) {
    const category = pairs.filter(p => p.category?.label === label);
    assert.deepEqual(category.map(p => p.category!.position), category.map((_, i) => i + 1));
    const qualification = category.filter(p => p.qualificationPosition);
    assert.deepEqual(qualification.map(p => p.qualificationPosition), qualification.map((_, i) => i + 1));
  }
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [{ ...pair, qualificationPosition: 1 }] }]).success, false);
  assert.equal(tournamentResults.safeParse([{ ...group, pairs: [{ ...pair, category: { label: 'Muži', position: 1 }, qualificationPosition: 0 }] }]).success, false);
  const schema = contentSchemas(z.string(), '2026-12-30').tournaments;
  assert.equal(schema.safeParse(current.data).success, true);
  for (const change of [{ resultsAsOf: '2026-12-29' }, { results: [] }, { endDate: undefined }, { endDate: '2026-12-31' }]) {
    assert.equal(schema.safeParse({ ...current.data, ...change }).success, false);
  }
  assert.equal(schema.safeParse({ ...current.data, completed: false, resultsAsOf: '2026-12-29' }).success, true);
  assert.equal(schema.safeParse({ ...current.data, completed: false, resultsAsOf: '2026-12-31' }).success, false);
  assert.equal(current.data.downloads.filter(d => !d.archived).length, 1);
  assert.ok(current.data.downloads.filter(d => d.archived).length > 0);
});


test('winner categories have one stable display order across editions, group order and source ties', () => {
  const validPair = tournamentResults.parse([group])[0]!.pairs[0]!;
  const labels = ['Muži', 'Ženy', 'Smíšené', 'Amatéři', 'Neregistrovaní'];
  const editions = validateContent().tournaments;
  for (const edition of editions) {
    const groups = edition.data.results;
    const before = structuredClone(groups);
    for (const includeOverall of [false, true]) {
      const winners = tournamentWinners(groups, includeOverall);
      const ranks = winners.map(w => labels.includes(w.label) ? labels.indexOf(w.label) + 1 : 0);
      assert.deepEqual(ranks, ranks.toSorted((a,b) => a-b), String(edition.data.year));
      assert.ok(winners.every(w => groups.some(g => g.pairs.includes(w.pair))));
      assert.ok(winners.every(w => !('order' in w)));
    }
    assert.deepEqual(groups, before);
  }
  const rows = ['Nová kategorie', 'Smíšené', 'Ženy', 'Neregistrovaní', 'Amatéři', 'Muži', 'Další kategorie', 'Muži'].map((label,i) => ({...validPair, position:i+1, category:{label,position:1}}));
  const groups = [{...group,pairs:rows}];
  const result = tournamentWinners(groups);
  assert.deepEqual(result.map(w=>w.label), ['Muži','Muži','Ženy','Smíšené','Neregistrovaní','Neregistrovaní','Nová kategorie','Další kategorie']);
  assert.deepEqual(result.filter(w=>w.label==='Muži').map(w=>w.pair),[rows[5],rows[7]]);
  const separate = ['Smíšené','Ženy','Muži'].map((label,i)=>({...group,id:`category-${i}`,label,pairs:[validPair]}));
  assert.deepEqual(tournamentWinners(separate,true).map(w=>w.label), ['Muži','Ženy','Smíšené']);
});


test('reviewed bests complete all played years while leaving unsupported registration unknown', () => {
  const editions = validateContent().tournaments;
  const played = editions.filter(e => e.data.results.length > 0);
  assert.equal(played.length, 21);
  let supplements = 0;
  for (const { data } of played) {
    const before = structuredClone(data.results);
    const winners = tournamentWinners(data.results, true, data.winnerSupplements);
    for (const label of ['Muži', 'Ženy', 'Smíšené']) assert.equal(winners.filter(w => w.label === label).length, 1, `${data.year}: ${label}`);
    assert.ok(!winners.some(w => w.label === 'Amatéři'));
    assert.ok(winners.every(w => data.results.some(g => g.pairs.includes(w.pair))));
    const unregistered = winners.filter(w => w.label === 'Neregistrovaní');
    assert.equal(unregistered.length, [2005,2006,2007,2008,2011,2017,2024,2025,2026].includes(data.year) ? 1 : 0, String(data.year));
    assert.equal(Boolean(data.winnerNote), unregistered.length === 0);
    assert.deepEqual(data.results, before);
    supplements += data.winnerSupplements.length;
  }
  assert.equal(supplements, 22);
  const awards = (year: number) => {
    const { data } = editions.find(e => e.data.year === year)!;
    return tournamentWinners(data.results, true, data.winnerSupplements);
  };
  assert.deepEqual(awards(2006).map(w => [w.label, w.pair.total]), [['Celkové pořadí dvojic',1877],['Muži',1877],['Ženy',1712],['Smíšené',1704],['Neregistrovaní',1559]]);
  assert.equal(awards(2007).find(w => w.label === 'Ženy')!.pair.total, 1679);
  assert.equal(awards(2005).find(w => w.label === 'Neregistrovaní')!.pair.total, 1443);
  assert.equal(awards(2024).find(w => w.label === 'Neregistrovaní')!.pair.total, 1826);
  const current = awards(2026);
  const unregistered = current.find(w => w.label === 'Neregistrovaní')!;
  assert.equal(unregistered.pair.total, 1924);
  assert.equal(unregistered.pair.category?.label, 'Muži', 'Registration award overlaps original gender category');
  assert.ok(unregistered.evidence);
  assert.equal(current.find(w => w.label === 'Smíšené')!.evidence, undefined);
  assert.deepEqual(awards(2021), []);
});

test('reviewed winner references reject missing, ambiguous, unconfirmed and renamed pairs and preserve ties', () => {
  const schema = contentSchemas(z.string()).tournaments;
  const supplement = { label: 'Muži', groupId: group.id, position: 1, players: pair.players.map(p => p.name), evidence: 'Checked source evidence.' };
  const edition = { year: 2000, description: 'Checked archive.', archived: true, results: [group], winnerSupplements: [supplement] };
  assert.equal(schema.safeParse(edition).success, true);
  for (const change of [{ groupId: 'absent' }, { position: 2 }, { players: ['Changed name', pair.players[1]!.name] }, { evidence: '' }, { label: 'Amatéři' }]) {
    assert.equal(schema.safeParse({ ...edition, winnerSupplements: [{ ...supplement, ...change }] }).success, false, JSON.stringify(change));
  }
  assert.equal(schema.safeParse({ ...edition, results: [{ ...group, rankingConfirmed: false }] }).success, false);
  assert.equal(schema.safeParse({ ...edition, results: [{ ...group, pairs: [pair, pair] }] }).success, false);
  assert.equal(schema.safeParse({ ...edition, winnerSupplements: [supplement, supplement] }).success, false);
  const parsed = schema.parse({ ...edition, results: [{ ...group, pairs: [pair, { ...pair, position: 2 }] }], winnerSupplements: [supplement, { ...supplement, position: 2 }] });
  const winners = tournamentWinners(parsed.results, true, parsed.winnerSupplements);
  assert.equal(winners.filter(w => w.label === 'Muži').length, 2);
  assert.ok(winners.filter(w => w.label === 'Muži').every(w => w.evidence === supplement.evidence));
  assert.throws(() => tournamentWinners([], true, parsed.winnerSupplements), /Invalid tournament/);
});
