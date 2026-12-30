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

test('unregistered rankings use explicit identities, require both players in doubles and keep separate starts',()=>{
 const groups=validateContent().tournaments.find(e=>e.data.year===2026)!.data.results;
 const people=JSON.parse(readFileSync('src/data/tournament-report-people.json','utf8'))[0];
 const result=tournamentReport(groups,people).unregistered;
 assert.equal(result.pairs.length,6);assert.equal(result.individuals.length,12);assert.equal(result.persons,12);
 assert.deepEqual(result.pairs.map(p=>p.total),[1924,1813,1778,1732,1715,1593]);
 assert.equal(result.individuals.filter(p=>p.category==='Muži').length,10);
 assert.equal(result.individuals.filter(p=>p.category==='Ženy').length,2);
 assert.equal(result.individuals[0]!.name,'Pešák David');assert.equal(result.individuals[0]!.total,980);
 assert.ok(!result.individuals.some(p=>p.name==='Hažva Jaroslav'));
 const partial=tournamentReport(groups,{...people,unregistered:['Pešák David']}).unregistered;
 assert.equal(partial.pairs.length,0);assert.equal(partial.individuals.length,1);
 assert.equal(tournamentReport(groups,{...people,unregistered:[]}).unregistered.persons,0);
 const repeated=tournamentReport(groups,{...people,unregistered:['Olda Roubek']}).unregistered;
 assert.ok(repeated.individuals.length>1);assert.equal(repeated.persons,1);
});
