"""Focused checks using the already published 46/48-pair workbooks; no browser suite."""
import importlib.util
from pathlib import Path
import shutil
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('zizkova', Path(__file__).with_name('update-zizkova.py'))
app = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)
REPO = app.ROOT


class ImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        for path in ['src/content/tournaments/2026.md', 'src/content/news/2026-12-20-zizkova-200-prubezne-vysledky.md', 'package.json']:
            target = self.root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / path, target)
        (self.root / 'docs').mkdir()
        (self.root / 'docs/tasks.md').write_text('Existing unrelated evidence.\n')
        (self.root / 'node_modules').symlink_to(REPO / 'node_modules', target_is_directory=True)
        (self.root / 'src/lib').symlink_to(REPO / 'src/lib', target_is_directory=True)
        for name in ['zapis-2026-12-20.xlsx', 'prehled-2026-12-20.xlsx', 'zapis-2026-12-20-v2.xlsx', 'prehled-2026-12-20-v2.xlsx']:
            target = self.root / 'public/downloads/zizkova-200' / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / 'public/downloads/zizkova-200' / name, target)
        # Keep the original interim regression fixtures independent of the current final edition.
        year_path = self.root / 'src/content/tournaments/2026.md'
        edition, body = app.load_content(year_path)
        edition.pop('completed', None)
        edition['resultsAsOf'] = '2026-12-20'
        edition['downloads'] = [d for d in edition['downloads'] if d['path'].endswith(('2026-12-20-v2.xlsx', '2026-12-20.xlsx'))]
        year_path.write_bytes(app.content_bytes(edition, body))
        self.source = self.root / 'public/downloads/zizkova-200/zapis-2026-12-20-v2.xlsx'
        self.overview = self.root / 'overview.xlsx'
        app.ROOT = self.root

    def tearDown(self):
        app.ROOT = REPO
        self.temp.cleanup()

    def test_identical_source_is_noop(self):
        before = (self.root / 'src/content/tournaments/2026.md').read_bytes()
        report = app.update(self.source, self.overview, write=True)
        self.assertIn('Beze změn', report['status'])
        self.assertEqual(report['pairs'], 48)
        self.assertFalse(self.overview.exists())
        self.assertEqual((self.root / 'src/content/tournaments/2026.md').read_bytes(), before)

    def test_replay_46_to_48(self):
        path = self.root / 'src/content/tournaments/2026.md'
        edition, body = app.load_content(path)
        edition['downloads'] = [d for d in edition['downloads'] if '-v2.xlsx' not in d['path']]
        sexes = app.known_players(app.openpyxl.load_workbook(self.root / 'public/downloads/zizkova-200/prehled-2026-12-20.xlsx'), [], [])
        old, _, _ = app.read_pairs(self.root / 'public/downloads/zizkova-200/zapis-2026-12-20.xlsx', sexes)
        edition['results'][0]['pairs'] = app.site_records(old)[0]
        path.write_bytes(app.content_bytes(edition, body))
        original = self.source.read_bytes()
        assignments = {'men': ['Jiří Novotný', 'Kotal Michael'], 'women': ['Renáta Babická', 'Lidman Linda']}
        preview = app.update(self.source, self.overview, **assignments)
        self.assertEqual(preview['added'], ['D47', 'D48'])
        self.assertFalse(self.overview.exists())
        report = app.update(self.source, self.overview, write=True, **assignments)
        self.assertEqual(report['qualification'], {'Smíšené': 12, 'Muži': 9, 'Ženy': 3})
        self.assertEqual(report['pending'][0]['code'], 'D49')
        edition, body = app.load_content(path)
        pairs = edition['results'][0]['pairs']
        self.assertEqual([p['total'] for p in pairs[:5]], [2111, 2052, 1980, 1966, 1948])
        self.assertEqual(pairs[2]['qualificationPosition'], 2)
        self.assertNotIn('qualificationPosition', pairs[3])
        book = app.openpyxl.load_workbook(self.overview, data_only=True)
        self.assertEqual(sum(isinstance(r[0], int) for r in book['Dvojice – smíšené'].values), 19)
        self.assertEqual(sum(isinstance(r[0], int) for r in book['Jednotlivci – celkem'].values), 96)
        self.assertEqual(self.source.read_bytes(), original)
        self.assertIn('Existing unrelated evidence.', (self.root / 'docs/tasks.md').read_text())
        news, article = app.load_content(self.root / 'src/content/news/2026-12-20-zizkova-200-prubezne-vysledky.md')
        self.assertIn('| 3. | Lidman Linda / Kotal Michael | 1000 + 980 | **1980** |', article)
        self.assertIn('2111 kuželek za dvojici!', article)
        self.assertIn('Beze změn', app.update(self.source, self.overview, write=True)['status'])

    def test_completed_correction_preserves_final_state_and_refreshes_distinct_count(self):
        import json
        for name in ['src/content/tournaments/2026.md', 'src/content/news/2026-12-30-zizkova-200-konecne-vysledky.md', 'src/data/tournament-report-people.json']:
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / name, target)
        year = self.root / 'src/content/tournaments/2026.md'
        edition, body = app.load_content(year)
        # Replay the previous completed source into today's correction.
        for kind in ['zapis', 'prehled']:
            path = f'/downloads/zizkova-200/{kind}-2026-12-29-9e70198d9c.xlsx'
            target = self.root / 'public' / path.lstrip('/')
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / 'public' / path.lstrip('/'), target)
        edition['downloads'] = [d for d in edition['downloads'] if '587ea92535' not in d['path']]
        old_source = self.root / 'public/downloads/zizkova-200/zapis-2026-12-29-9e70198d9c.xlsx'
        sexes = app.known_players(app.openpyxl.load_workbook(self.root / 'public/downloads/zizkova-200/prehled-2026-12-29-9e70198d9c.xlsx'), [], [])
        pairs, _, _ = app.read_pairs(old_source, sexes)
        edition['results'][0]['pairs'] = app.site_records(pairs)[0]
        year.write_bytes(app.content_bytes(edition, body))
        people = self.root / 'src/data/tournament-report-people.json'
        data = json.loads(people.read_text())
        data[0]['women'].remove('Křemenová Lenka ml.')
        people.write_text(json.dumps(data, ensure_ascii=False))
        article = self.root / 'src/content/news/2026-12-30-zizkova-200-konecne-vysledky.md'
        article.write_text(article.read_text().replace('181', '180'))
        source = REPO / 'public/downloads/zizkova-200/zapis-2026-12-29-587ea92535.xlsx'
        report = app.update(source, self.overview, write=True, men=['Vrabec Milan', 'Šneberger Michal'], women=['Křemenová Lenka ml.', 'Fürbacherova Pavlína', 'Blechová Václava'])
        final, body = app.load_content(year)
        self.assertTrue(final['completed'])
        self.assertNotIn('resultsAsOf', final)
        self.assertEqual(len([d for d in final['downloads'] if not d.get('archived')]), 1)
        self.assertTrue(all(d.get('archived') for d in final['downloads'][1:]))
        self.assertIn('Turnaj je ukončen', body)
        self.assertNotIn('Pořadí je průběžné', body)
        self.assertEqual(report['pairs'], 104)
        self.assertEqual(report['added'], [])
        self.assertEqual(report['qualification'], {'Smíšené': 17, 'Muži': 8, 'Ženy': 5})
        self.assertIn('181 různých lidí', article.read_text())
        self.assertEqual(len(json.loads(people.read_text())[0]['unregistered']), 12)
        self.assertNotIn('180', article.read_text())
        before = {p: p.read_bytes() for p in [year, people, article, self.overview]}
        self.assertIn('Beze změn', app.update(source, self.overview, write=True)['status'])
        self.assertEqual(before, {p: p.read_bytes() for p in before})

    def test_unregistered_uses_registration_column_independently_of_mcr(self):
        sexes = app.known_players(app.openpyxl.load_workbook(self.root / 'public/downloads/zizkova-200/prehled-2026-12-20-v2.xlsx'), [], [])
        book = app.openpyxl.load_workbook(self.source, data_only=True)
        changed = self.root / 'registration.xlsx'
        book['ZÁPIS']['G3'], book['ZÁPIS']['G4'] = 'nereg.', ' NEREG '
        book['ZÁPIS']['F3'], book['ZÁPIS']['F4'] = 'Ne', 'Ne'
        book.save(changed)
        pairs, _, _ = app.read_pairs(changed, sexes)
        self.assertEqual(pairs[0]['unregistered'], [p['name'] for p in pairs[0]['players']])
        book['ZÁPIS']['G3'], book['ZÁPIS']['G4'] = '12345', None
        book.save(changed)
        pairs, _, _ = app.read_pairs(changed, sexes)
        self.assertEqual(pairs[0]['unregistered'], [])
        self.assertFalse(pairs[0]['eligible'])

    def test_nereg_excludes_qualification_and_unknown_flags_fail(self):
        sexes = app.known_players(app.openpyxl.load_workbook(self.root / 'public/downloads/zizkova-200/prehled-2026-12-20-v2.xlsx'), [], [])
        book = app.openpyxl.load_workbook(self.source, data_only=True)
        changed = self.root / 'flags.xlsx'
        for flags, eligible in [(('Ano', 'Ano'), True), (('nereg', 'Ano'), False), (('Ano', ' NEREG '), False), (('nereg', 'nereg'), False)]:
            book['ZÁPIS']['F3'], book['ZÁPIS']['F4'] = flags
            book.save(changed)
            pairs, _, _ = app.read_pairs(changed, sexes)
            self.assertEqual(pairs[0]['eligible'], eligible)
        book['ZÁPIS']['F3'] = 'nejasné'
        book.save(changed)
        with self.assertRaisesRegex(ValueError, 'Nejasný údaj MČR'):
            app.read_pairs(changed, sexes)

    def test_reject_loss_bad_sums_and_unknown_category(self):
        year = self.root / 'src/content/tournaments/2026.md'
        before = year.read_bytes()
        with self.assertRaisesRegex(ValueError, 'Zmizely dokončené'):
            app.update(self.root / 'public/downloads/zizkova-200/zapis-2026-12-20.xlsx', self.overview, write=True)
        self.assertEqual(year.read_bytes(), before)
        self.assertFalse(self.overview.exists())
        sexes = app.known_players(app.openpyxl.load_workbook(self.root / 'public/downloads/zizkova-200/prehled-2026-12-20-v2.xlsx'), [], [])
        book = app.openpyxl.load_workbook(self.source, data_only=True)
        book['ZÁPIS']['H3'] = book['ZÁPIS']['H3'].value + 1
        bad = self.root / 'bad.xlsx'
        book.save(bad)
        with self.assertRaisesRegex(ValueError, 'Nesouhlasí dráha'):
            app.read_pairs(bad, sexes)
        book['ZÁPIS']['E3'] = 'Nové Jméno'
        book.save(bad)
        with self.assertRaisesRegex(ValueError, 'Neznámá kategorie'):
            app.read_pairs(bad, sexes)
        with self.assertRaisesRegex(ValueError, 'Rozporná kategorie'):
            app.known_players(app.openpyxl.load_workbook(self.root / 'public/downloads/zizkova-200/prehled-2026-12-20-v2.xlsx'), ['Lidman Linda'], [])


if __name__ == '__main__':
    unittest.main()
