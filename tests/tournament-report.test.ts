import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateContent } from '../scripts/check-content.ts';
import { personKey, tournamentReport } from '../src/lib/tournament-report.ts';
test('final report counts distinct identities while retaining every performance and rankings',()=>{
 const groups=validateContent().tournaments.find(e=>e.data.year===2026)!.data.results;
 const people=JSON.parse(readFileSync('src/data/tournament-report-people.json','utf8'))[0];
 const result=tournamentReport(groups,people);
 const invalid=structuredClone(groups);invalid[0]!.pairs[0]!.players[0]!.name='Neznámý hráč';
 assert.throws(()=>tournamentReport(invalid,people),/Unknown or conflicting/);
 assert.equal(result.pairs.length,104);assert.equal(result.individuals.length,208);assert.equal(result.persons,181);
 assert.equal(personKey('Mašková Blanka'),personKey('Blanka Mašková'));
 assert.notEqual(personKey('Baloun Jiří'),personKey('Baloun Jiří st.'));
 assert.notEqual(personKey('Křemenová Lenka'),personKey('Křemenová Lenka ml.'));
 assert.equal(result.individuals.find(p=>p.name==='Křemenová Lenka ml.')!.category,'Ženy');
 for(const field of ['fulls','spares'] as const){
  const metric=field==='fulls'?'full':'spares';
  assert.deepEqual(new Set(result[field]),new Set(result.pairs));
  assert.ok(result[field].every((p,i,a)=>i===0||a[i-1]![metric]>=p[metric]));
 }
 assert.deepEqual(result.categories.map(c=>c.pairs.length),[61,7,36]);
 assert.equal(people.aliases['Olda Roubek'],'Roubek Oldřich');
 assert.ok(result.individuals.filter(p=>personKey(p.name)===personKey('Roubek Oldřich')).length>1);
 assert.equal(result.individuals.find(p=>personKey(p.name)===personKey('Thea Petrů'))!.category,'Ženy');
});
