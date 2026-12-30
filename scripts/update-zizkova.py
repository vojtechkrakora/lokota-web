#!/usr/bin/env python3
"""Local 2026 XLSX preparation. Preview by default; no Git/network publication."""
import argparse
import collections
from copy import copy
from datetime import date, datetime
import hashlib
from html import escape
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from zoneinfo import ZoneInfo

import openpyxl
import yaml

ROOT = Path(__file__).resolve().parents[1]
YEAR = 2026
LABELS = {'muži': 'Muži', 'ženy': 'Ženy', 'smíšené': 'Smíšené'}
FIELDS = ('full', 'spares', 'total', 'errors')
START, END = '<!-- zizkova-results:start -->', '<!-- zizkova-results:end -->'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def identity(name):
    return ' '.join(sorted(unicodedata.normalize('NFC', name.strip()).casefold().split()))


def load_content(path):
    _, front, body = path.read_text().split('---', 2)
    return yaml.safe_load(front), body


def content_bytes(front, body):
    return ('---\n' + yaml.safe_dump(front, allow_unicode=True, sort_keys=False, width=140) + '---\n' + body).encode()


def marked(body, text):
    require(body.count(START) == body.count(END) == 1, 'Chybí jednoznačný generovaný blok v Markdownu; viz docs/zizkova-200-update.md.')
    before, rest = body.split(START)
    _, after = rest.split(END)
    return before + START + '\n\n' + text.strip() + '\n\n' + END + after


def markdown_text(value):
    return escape(value, quote=False).replace('|', r'\|').replace('\n', ' ')


def czech_date(value):
    months = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince']
    return f'{value.day}. {months[value.month - 1]} {value.year}'


def known_players(workbook, men, women):
    result = {}
    for sex, supplied in [('muži', men), ('ženy', women)]:
        names = [row[1] for row in workbook['Jednotlivci – ' + sex].values if isinstance(row[0], int)] + list(supplied)
        for name in names:
            key = identity(name)
            require(key not in result or result[key] == sex, f'Rozporná kategorie hráče: {name}')
            result[key] = sex
    return result


def read_pairs(source, sexes):
    workbook = openpyxl.load_workbook(source, data_only=True)
    require('ZÁPIS' in workbook, 'Zdroj nemá list ZÁPIS. Použijte zápis, nikoliv přehledový sešit.')
    sheet = workbook['ZÁPIS']
    pairs, pending, dates, seen, unknown = [], [], [], set(), set()
    for row in range(3, sheet.max_row):
        code = str(sheet.cell(row, 3).value or '')
        if not re.fullmatch(r'D\d+1', code):
            continue  # Ignore template slots and historical Maxima footer.
        names = [sheet.cell(i, 5).value for i in [row, row + 1]]
        if not any(names):
            continue
        code = code[:-1]
        require(code not in seen and sheet.cell(row + 1, 3).value == code + '2', f'Chybná/duplicitní dvojice {code}, řádek {row}.')
        seen.add(code)
        names = [str(n or '').strip() for n in names]
        required = [8, 9, 11, 12, 13, 15, 16, 17, 19, 20, 21, 23]
        if not all(names) or any(sheet.cell(i, c).value is None for i in [row, row + 1] for c in required):
            pending.append({'code': code, 'names': names})
            continue
        unknown.update(name for name in names if identity(name) not in sexes)
        if any(identity(name) not in sexes for name in names):
            continue
        players, flags = [], []
        for i, name in zip([row, row + 1], names):
            require(identity(name) in sexes, f'Neznámá kategorie: {name}. Doplňte --man "{name}" nebo --woman "{name}".')
            player = {'name': name, 'club': str(sheet.cell(i, 4).value or '').strip()}
            require(player['club'], f'Chybí oddíl: {name}.')
            for field, column in zip(FIELDS, [24, 25, 26, 27]):
                value = sheet.cell(i, column).value
                require(type(value) is int and value >= 0, f'Chybí platný součet {field}: {name}. Otevřete a uložte zápis v Excelu.')
                player[field] = value
            for lane in [8, 12, 16, 20]:
                values = [sheet.cell(i, lane + j).value for j in range(4)]
                require(all(type(v) is int and v >= 0 for v in values) and values[0] + values[1] == values[2], f'Nesouhlasí dráha: {name}, řádek {i}.')
            for field, column in zip(FIELDS, [8, 9, 10, 11]):
                require(sum(sheet.cell(i, column + j * 4).value for j in range(4)) == player[field], f'Nesouhlasí součet {field}: {name}. Přepočítejte a uložte Excel.')
            require(player['full'] + player['spares'] == player['total'], f'Nesouhlasí celkem: {name}.')
            stamp = sheet.cell(i, 1).value
            require(isinstance(stamp, (datetime, date)), f'Chybí datum startu: {name}.')
            stamp = stamp.date() if isinstance(stamp, datetime) else stamp
            require(stamp.year == YEAR and stamp <= datetime.now(ZoneInfo('Europe/Prague')).date(), f'Neplatné datum startu: {name}, {stamp}.')
            dates.append(stamp)
            flag = str(sheet.cell(i, 6).value or '').strip().casefold()
            require(flag in ('ano', 'ne', 'nereg', ''), f'Nejasný údaj MČR: {name}.')
            flags.append(flag)
            players.append(player)
        pair = {'code': code, 'players': players, 'eligible': flags == ['ano', 'ano']}
        pair['unregistered'] = [name for i, name in zip([row, row + 1], names) if str(sheet.cell(i, 7).value or '').strip().casefold().rstrip('.') == 'nereg']
        sexes_pair = [sexes[identity(p['name'])] for p in players]
        pair['sex'] = sexes_pair[0] if sexes_pair[0] == sexes_pair[1] else 'smíšené'
        for field, column in zip(FIELDS, [30, 31, 32, 33]):
            pair[field] = sum(p[field] for p in players)
            require(sheet.cell(row, column).value == pair[field], f'Nesouhlasí dvojice {code}: {field}.')
            if column != 33:
                require(sheet.cell(row + 1, column).value == pair[field], f'Nesouhlasí druhý řádek dvojice {code}.')
        pairs.append(pair)
    require(not unknown, 'Neznámá kategorie hráčů: ' + '; '.join(sorted(unknown)) + '. Každé jméno doplňte pomocí --man nebo --woman.')
    require(pairs, 'Zápis neobsahuje žádnou úplnou dvojici.')
    return pairs, pending, max(dates)


def sort_key(pair):
    return -pair['total'], -pair['spares'], pair['errors']


def site_records(pairs):
    categories, qualification, records = collections.Counter(), collections.Counter(), []
    for index, pair in enumerate(sorted(pairs, key=sort_key), 1):
        label = LABELS[pair['sex']]
        categories[label] += 1
        record = dict(position=index, players=pair['players'], **{k: pair[k] for k in FIELDS}, category={'label': label, 'position': categories[label]})
        if pair['eligible']:
            qualification[label] += 1
            record['qualificationPosition'] = qualification[label]
        records.append(record)
    return records, qualification


def overview_bytes(workbook, pairs, sexes, cutoff, pending, completed=False):
    players = [dict(p, sex=sexes[identity(p['name'])], pair=' – '.join(v['name'] for v in pair['players'])) for pair in pairs for p in pair['players']]
    expected = {}
    titles = ['Dvojice – ' + s for s in ['celkem', *LABELS]] + ['Jednotlivci – ' + s for s in ['celkem', 'muži', 'ženy']] + ['Kvalifikace – ' + s for s in LABELS]
    for title in titles:
        require(title in workbook, f'Chybí list přehledu: {title}.')
        sheet = workbook[title]
        is_pair, is_qual = not title.startswith('Jednotlivci'), title.startswith('Kvalifikace')
        sex = title.split(' – ')[1]
        selected = sorted([p for p in (pairs if is_pair else players) if (sex == 'celkem' or p['sex'] == sex) and (not is_qual or p['eligible'])], key=sort_key)
        rows = []
        for rank, p in enumerate(selected, 1):
            name = ' – '.join(v['name'] for v in p['players']) if is_pair else p['name']
            club = ' / '.join(dict.fromkeys(v['club'] for v in p['players'])) if is_pair else p['club']
            rows.append([rank, name, *([] if is_pair else [p['pair']]), club, p['full'], p['spares'], p['total'], p['errors']])
        expected[title] = rows
        width = 7 if is_pair else 8
        styles = [[copy(sheet.cell(i, j)._style) for j in range(1, width + 1)] for i in [3, 4]]
        note_style = copy(sheet.cell(sheet.max_row, 1)._style)
        notes = ['Řazení: 1) vyšší Celkem, 2) vyšší Dorážka, 3) nižší počet chyb.',
                 ('Konečné' if completed else 'Průběžné') + ' pořadí s Ano u obou hráčů; nejde o potvrzení postupu na MČR.' if is_qual else 'Zdroj: list ZÁPIS v původním souboru; pouze dokončené dvojice.',
                 f'Stav k {cutoff.strftime("%d. %m. %Y")}: {len(pairs)} dokončených dvojic; nezahrnuté neúplné/přihlášené dvojice: {len(pending)}.']
        for merged in list(sheet.merged_cells.ranges):
            if merged.min_row > 2:
                sheet.unmerge_cells(str(merged))
        sheet.delete_rows(3, max(0, sheet.max_row - 2))
        for i, values in enumerate(rows, 3):
            for j, value in enumerate(values, 1):
                cell = sheet.cell(i, j, value)
                cell._style = copy(styles[(i - 3) % 2][j - 1])
        for i, text in enumerate(notes, len(rows) + 4):
            sheet.cell(i, 1, text)._style = copy(note_style)
            sheet.merge_cells(start_row=i, end_row=i, start_column=1, end_column=width)
        sheet.auto_filter.ref = f'A2:{openpyxl.utils.get_column_letter(width)}{len(rows) + 2}'
    from io import BytesIO
    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    reread = openpyxl.load_workbook(output, data_only=True)
    for title, rows in expected.items():
        actual = [list(row) for row in reread[title].iter_rows(min_row=3, max_row=len(rows) + 2, values_only=True)] if rows else []
        require(actual == rows, f'Kontrola uloženého přehledu selhala: {title}.')
    return output.getvalue()


def final_article_output(records, men, women, pairs):
    people_path = ROOT / 'src/data/tournament-report-people.json'
    final_path = ROOT / 'src/content/news/2026-12-30-zizkova-200-konecne-vysledky.md'
    require(people_path.exists() and final_path.exists(), 'Chybí závěrečný článek nebo ověřené identity.')
    people = json.loads(people_path.read_text())
    config = next(p for p in people if p['year'] == YEAR)
    config['unregistered'] = sorted({name for pair in pairs for name in pair['unregistered']})
    for key, names in [('men', men), ('women', women)]:
        config[key] = sorted(set(config[key]) | set(names))
    code = "import {tournamentReport} from './src/lib/tournament-report.ts';import{contentSchemas}from'./src/lib/content-rules.ts';import{z}from'astro/zod';let s='';for await(const c of process.stdin)s+=c;const d=JSON.parse(s);contentSchemas(z.string()).news.parse(d.news);const r=tournamentReport([{id:'celkove',label:'Celkové pořadí',pairs:d.records}],d.people);console.log(JSON.stringify({pairs:r.pairs.length,starts:r.individuals.length,persons:r.persons}));"
    news, body = load_content(final_path)
    validated = subprocess.run(['node', '--input-type=module', '-e', code], cwd=ROOT, input=json.dumps({'records': records, 'people': config, 'news': news}).encode(), capture_output=True, check=True)
    counts = json.loads(validated.stdout)
    # The article's winner prose needs editorial review if the podium changes.
    old, _ = load_content(ROOT / f'src/content/tournaments/{YEAR}.md')
    def podium(rows):
        return [(r['total'], [(identity(p['name']), p['total']) for p in r['players']]) for r in rows[:3]]
    require(podium(records) == podium(old['results'][0]['pairs']), 'Změnila se první trojice; závěrečný článek vyžaduje redakční kontrolu před aktualizací.')
    for field in ['title', 'summary']:
        text = news[field]
        text = re.sub(r'\d+ dvojic', str(counts['pairs']) + ' dvojic', text)
        text = re.sub(r'\d+ (účastníků|různých lidí)', lambda m: str(counts['persons']) + ' ' + m[1], text)
        text = re.sub(r'\d+ hráčských startech', str(counts['starts']) + ' hráčských startech', text)
        news[field] = text
    for pattern, value in [(r'\d+ startů dvojic', f"{counts['pairs']} startů dvojic"), (r'\d+ hráčských startů', f"{counts['starts']} hráčských startů"), (r'\d+ různých lidí', f"{counts['persons']} různých lidí")]:
        require(len(re.findall(pattern, body)) == 1, 'Chybí jednoznačný údaj v závěrečném článku: ' + pattern)
        body = re.sub(pattern, value, body)
    subprocess.run(['node', '--input-type=module', '-e', "import{contentSchemas}from'./src/lib/content-rules.ts';import{z}from'astro/zod';let s='';for await(const c of process.stdin)s+=c;contentSchemas(z.string()).news.parse(JSON.parse(s));"], cwd=ROOT, input=json.dumps(news).encode(), check=True)
    return {people_path: (json.dumps(people, ensure_ascii=False, indent=2) + '\n').encode(), final_path: content_bytes(news, body)}


def update(source, overview, write=False, men=(), women=(), allow_removals=False):
    source, overview = source.resolve(), overview.resolve()
    require(overview.suffix.lower() == '.xlsx', 'Výstupní přehled musí být XLSX.')
    require(source != overview, 'Výstupní přehled nesmí přepsat zdrojový zápis.')
    edition_path = ROOT / f'src/content/tournaments/{YEAR}.md'
    news_path = ROOT / 'src/content/news/2026-12-20-zizkova-200-prubezne-vysledky.md'
    edition, body = load_content(edition_path)
    news, article = load_content(news_path)
    completed = edition.get('completed', False)
    require(not edition.get('archived') and (completed or edition.get('resultsAsOf')), 'Skript je určen pro průběžný nebo ukončený ročník 2026.')
    downloads = edition['downloads']
    previous_source = ROOT / 'public' / next(d['path'].lstrip('/') for d in downloads if '/zapis-' in d['path'])
    template = overview if overview.exists() else ROOT / 'public' / next(d['path'].lstrip('/') for d in downloads if '/prehled-' in d['path'])
    workbook = openpyxl.load_workbook(template)
    sexes = known_players(workbook, men, women)
    pairs, pending, cutoff = read_pairs(source, sexes)
    old_pairs, _, old_cutoff = read_pairs(previous_source, sexes)
    old_codes, new_codes = {p['code'] for p in old_pairs}, {p['code'] for p in pairs}
    require(allow_removals or not old_codes - new_codes, 'Zmizely dokončené dvojice: ' + ', '.join(sorted(old_codes - new_codes)) + '. Zkontrolujte zdroj; úmyslné odstranění vyžaduje --allow-removals.')
    require(cutoff.isoformat() >= edition.get('resultsAsOf', old_cutoff.isoformat()), 'Zdroj je starší než zveřejněné výsledky.')
    source_bytes = source.read_bytes()
    if source_bytes == previous_source.read_bytes():
        return {'status': 'Beze změn: tento zápis již je zveřejněný.', 'pairs': len(pairs), 'pending': len(pending)}
    records, qualification = site_records(pairs)
    old_by_code = {p['code']: p for p in old_pairs}
    changed = [p['code'] for p in pairs if p['code'] in old_by_code and p != old_by_code[p['code']]]
    report = {'status': 'Připraveno', 'pairs': len(pairs), 'starts': len(pairs) * 2, 'added': sorted(new_codes - old_codes), 'changed': changed,
              'removed': sorted(old_codes - new_codes), 'pending': pending, 'qualification': dict(qualification),
              'top3': [{'names': ' / '.join(p['name'] for p in r['players']), 'total': r['total']} for r in records[:3]]}
    if not write:
        report['status'] = 'Náhled; nic nezapsáno. Pro provedení přidejte --write.'
        return report
    stamp = czech_date(cutoff)
    tag = cutoff.isoformat() + '-' + hashlib.sha256(source_bytes).hexdigest()[:10]
    paths = {kind: f'/downloads/zizkova-200/{kind}-{tag}.xlsx' for kind in ['prehled', 'zapis']}
    edition['description'] = (f'Turnaj Žižkova 200 2026 je ukončen. Konečné výsledky {len(pairs)} dvojic a pořadí kvalifikace na MČR.' if completed else f'Průběžné výsledky Žižkovy 200 k {stamp}: {len(pairs)} dokončených dvojic a kvalifikace MČR podle kategorií.')
    if not completed:
        edition['resultsAsOf'] = cutoff.isoformat()
    edition['results'] = [{'id': 'celkove', 'label': 'Celkové pořadí dvojic' if completed else 'Průběžné celkové pořadí dvojic', 'pairs': records}]
    edition['downloads'] = [{'label': f'Přehled konečných výsledků a kvalifikace — {len(pairs)} dvojic (XLSX)' if completed else f'Průběžný přehled výsledků a kvalifikace k {stamp} — {len(pairs)} dvojic (XLSX)', 'path': paths['prehled']},
                            {'label': f'Původní zápis startů k {stamp} (XLSX)', 'path': paths['zapis']}] + [dict(d, label=d['label'] if d['label'].startswith('Předchozí') else 'Předchozí ' + d['label'][0].lower() + d['label'][1:]) for d in downloads if d['path'] not in paths.values()]
    if completed:
        for download in edition['downloads'][1:]:
            download['archived'] = True
    counts = ', '.join(f'{LABELS[s]}: {qualification[LABELS[s]]}' for s in LABELS)
    pending_text = ('Nezahrnuté dvojice bez úplných výkonů: ' + '; '.join(p['code'] + ': ' + ' / '.join(markdown_text(n) for n in p['names']) for p in pending) + '.') if pending else 'Všechny pojmenované dvojice mají úplné výkony.'
    state = 'Turnaj je ukončen; jde o konečné pořadí.' if completed else 'Pořadí je průběžné.'
    heading = 'Konečné' if completed else 'Průběžné'
    report_link = '/novinky/zizkova-200-2026-zaverecne-ohlednuti/' if completed else f"/novinky/{news['slug']}/"
    body = marked(body, f'''## {heading} výsledky a kvalifikace

Stav k **{stamp}**: **{len(pairs)} dokončených dvojic a {len(pairs) * 2} hráčských startů**. {state} Řadíme podle vyššího celkového výkonu, vyšší dorážky a menšího počtu chyb; při úplné shodě podle pořadí zápisu. Jména a opakované starty zůstávají podle zdroje.

{pending_text}

Kvalifikace MČR zahrnuje pouze dvojice s údajem **Ano u obou hráčů**: **{counts}**. Pořadí neznamená potvrzený postup. Všechny dokončené dvojice jsou v samostatných úplných kategoriích bez ohledu na účast v kvalifikaci.

[{'Závěrečný článek s vítězi a podrobnými přehledy' if completed else 'Článek s aktuální první trojicí'}]({report_link}).''')
    news['title'] = 'Žižkova 200 2026: ' + ('konečné' if completed else 'průběžné') + ' výsledky'
    news['summary'] = f'{heading} výsledky k {stamp}: {len(pairs)} dokončených dvojic. Vedoucí dvojice má {records[0]["total"]} kuželek; na webu najdete úplné kategorie i kvalifikaci MČR.'
    table = '\n'.join(f'| {i}. | {" / ".join(markdown_text(p["name"]) for p in r["players"])} | {" + ".join(str(p["total"]) for p in r["players"])} | **{r["total"]}** |' for i, r in enumerate(records[:3], 1))
    article = marked(article, f'''## První tři dvojice {'konečného' if completed else 'průběžného'} pořadí

| Pořadí | Dvojice | Výkony hráčů | Součet |
| --- | --- | --- | --- |
{table}

**Aktualizace k {stamp}: {len(pairs)} dvojic a {len(pairs) * 2} hráčských startů.** {'Turnaj je ukončen; výsledky jsou konečné.' if completed else 'Výsledky jsou průběžné.'} Opakované starty zůstávají samostatné.

{pending_text}

Kvalifikace MČR — **{counts}**. Zahrnuje pouze dvojice s Ano u obou hráčů; uvedené pořadí není potvrzením postupu.

[Úplné pořadí kategorií a výsledky](/zizkova-200/2026/#vysledky-2026-kategorie) · [Kvalifikace MČR](/zizkova-200/2026/#vysledky-2026-kvalifikace) · [Přehled ke stažení (XLSX)]({paths['prehled']})

Zdroj: dodaný zápis startů k {stamp}. Řazení: celkem, dorážka, menší počet chyb.''')
    final_output = final_article_output(records, men, women, pairs) if completed else {}
    # Reuse the site's real schemas before touching any tracked file.
    validation = "import {contentSchemas} from './src/lib/content-rules.ts';import{z}from'astro/zod';let s='';for await(const c of process.stdin)s+=c;const d=JSON.parse(s),v=contentSchemas(z.string());v.tournaments.parse(d.edition);v.news.parse(d.news);"
    subprocess.run(['node', '--input-type=module', '-e', validation], cwd=ROOT, input=json.dumps({'edition': edition, 'news': news}).encode(), check=True)
    xlsx = overview_bytes(workbook, pairs, sexes, cutoff, pending, completed)
    output = {edition_path: content_bytes(edition, body), news_path: content_bytes(news, article), overview: xlsx,
              ROOT / 'public' / paths['prehled'].lstrip('/'): xlsx, ROOT / 'public' / paths['zapis'].lstrip('/'): source_bytes}
    output.update(final_output)
    tasks_path = ROOT / 'docs/tasks.md'
    evidence = f'\n\n**T-62 aktualizace {cutoff.isoformat()}:** {source.name}; SHA-256 {hashlib.sha256(source_bytes).hexdigest()}; {len(pairs)} dvojic/{len(pairs) * 2} startů; nové {", ".join(report["added"]) or "žádné"}; změněné {", ".join(changed) or "žádné"}; neúplné {len(pending)}. Součty, uložený přehled a schémata ověřeny; lokální příprava, publikace následuje samostatně.\n'
    output[tasks_path] = tasks_path.read_bytes() + evidence.encode()
    require(source not in output, 'Zdrojový zápis nesmí být výstupem.')
    for path in [ROOT / 'public' / p.lstrip('/') for p in paths.values()]:
        require(not path.exists() or path.read_bytes() == output[path], 'Existující originál by se přepsal: ' + str(path))
    before = {p: p.read_bytes() if p.exists() else None for p in output}
    backup = ROOT / '.cache/zizkova-updates' / datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    backup.mkdir(parents=True)
    for i, (path, data) in enumerate(before.items()):
        if data is not None:
            (backup / f'{i}-{path.name}').write_bytes(data)
    (backup / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
    try:
        for path, data in output.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
                temp.write(data)
                temp_path = Path(temp.name)
            temp_path.replace(path)
    except Exception:
        for path, data in before.items():
            if data is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(data)
        raise
    report.update(status='Zapsáno; commit a nasazení proveďte běžným postupem.', backup=str(backup), downloads=paths)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Původní XLSX s listem ZÁPIS')
    parser.add_argument('--overview', type=Path, default=Path.home() / 'Downloads/Prehledove_poradi_Zizkovka_2026.xlsx')
    parser.add_argument('--write', action='store_true', help='Zapsat ověřené výsledky, přehled a článek')
    parser.add_argument('--man', action='append', default=[], help='Výslovně zařadit nové jméno mezi muže; lze opakovat')
    parser.add_argument('--woman', action='append', default=[], help='Výslovně zařadit nové jméno mezi ženy; lze opakovat')
    parser.add_argument('--allow-removals', action='store_true', help='Povolit úmyslné odstranění dokončených dvojic')
    args = parser.parse_args()
    try:
        print(json.dumps(update(args.source, args.overview, args.write, args.man, args.woman, args.allow_removals), ensure_ascii=False, indent=2))
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        print('Aktualizace zastavena: ' + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
