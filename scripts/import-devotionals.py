"""Import complete, unabridged readings from pinned CCEL public-domain XML.

Usage: python scripts/import-devotionals.py /path/to/downloaded/xml
Requires lxml. No generated interpretations or third-party introductions are imported.
"""
import hashlib
import json
import re
import sys
from pathlib import Path
from lxml import etree as ET

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {
    'morneve': ('spurgeon', '3512797ae879d4fdbdcde90e5ebc04299e501658fd8fb6c09977c2e2648ad0a4'),
    'checkbook': ('spurgeon', '1ccea86d9afeda4fd9f554a8a2a33fb50f3e033f40c9990513b7582a5865ec28'),
    'waiting': ('murray', '5a8dfb834cad410ee3b832ddd88d6f1535b2a22286b3ed2a2c29a37ff868ff39'),
    'working': ('murray', '17a396f73a37f4d7e9136cdf267df8f21176788be20db0622a89b0e39675eace'),
}
BOOKS = dict(item.split(':') for item in 'Gen:GEN Exod:EXO Lev:LEV Num:NUM Deut:DEU Josh:JOS Judg:JDG Ruth:RUT 1Sam:1SA 2Sam:2SA 1Kgs:1KI 2Kgs:2KI Job:JOB Ps:PSA Prov:PRO Song:SNG Isa:ISA Jer:JER Lam:LAM Ezek:EZK Dan:DAN Hos:HOS Joel:JOL Mic:MIC Matt:MAT Mark:MRK Luke:LUK John:JHN Acts:ACT Rom:ROM 1Cor:1CO 2Cor:2CO Gal:GAL Eph:EPH Phil:PHP Col:COL 1Tim:1TI 2Tim:2TI Titus:TIT Heb:HEB Jas:JAS 1Pet:1PE 2Pet:2PE 1John:1JN Rev:REV'.split())
NAMES = dict(zip(BOOKS.values(), ['Genesis','Exodus','Leviticus','Numbers','Deuteronomy','Joshua','Judges','Ruth','1 Samuel','2 Samuel','1 Kings','2 Kings','Job','Psalms','Proverbs','Song of Solomon','Isaiah','Jeremiah','Lamentations','Ezekiel','Daniel','Hosea','Joel','Micah','Matthew','Mark','Luke','John','Acts','Romans','1 Corinthians','2 Corinthians','Galatians','Ephesians','Philippians','Colossians','1 Timothy','2 Timothy','Titus','Hebrews','James','1 Peter','2 Peter','1 John','Revelation']))

def text(el):
    # Page markers have no content; retain original words, punctuation and poems.
    return re.sub(r'\s+', ' ', ''.join(el.itertext())).strip()

def passages(refs):
    result = []
    for ref in refs:
        for part in ref.get('parsed', '').split(';'):
            match = re.fullmatch(r'\|([^|]+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)', part)
            if not match:
                raise ValueError('Unparsed source reference: ' + ET.tostring(ref, encoding='unicode'))
            book, chapter, first, last_chapter, last = match.groups()
            chapter, first, last_chapter, last = map(int, (chapter, first, last_chapter, last))
            assert not last_chapter or last_chapter == chapter, 'Review cross-chapter reference'
            value = {'book': BOOKS[book], 'chapter': chapter, 'verse': first, 'endVerse': last or first}
            if result and result[-1]['book'] == value['book'] and result[-1]['chapter'] == chapter and result[-1]['endVerse'] + 1 == first:
                result[-1]['endVerse'] = value['endVerse']
            elif value not in result:
                result.append(value)
    assert result
    return result

def session(number, title, blocks, refs, url, label):
    content = '\n\n'.join(text(b) for b in blocks if text(b))
    assert 500 < len(content) < 100000
    return {'number': number, 'title': title, 'passages': passages(refs), 'devotional': content,
            'questions': [], 'practice': None, 'sourceUrl': url, 'sourceLabel': label}

def plan(id, title, cover, author, work, description, minutes, tone, sessions):
    source_author = SOURCES[work][0]
    return {'id': id, 'versionId': id + '-v1', 'version': 1, 'title': title, 'bookName': cover,
            'author': author, 'kind': 'Classic devotional', 'description': description,
            'minutes': minutes, 'tone': tone, 'sourceUrl': f'https://ccel.org/ccel/{source_author}/{work}.html',
            'credits': f'{author} · Public-domain text, transcribed by Christian Classics Ethereal Library. Original wording retained; formatting normalized. Scripture quotations within the historical text retain its original wording. The reading step uses your selected translation.',
            'sessions': sessions}

def load(directory, name):
    data = (directory / (name + '.xml')).read_bytes()
    assert hashlib.sha256(data).hexdigest() == SOURCES[name][1], 'Source changed; review before importing: ' + name
    return ET.fromstring(data, ET.XMLParser(resolve_entities=False, no_network=True))

def main(directory):
    root = load(directory, 'morneve')
    plans = []
    for suffix, title, cover, tone in [('am', 'A month of mornings with Spurgeon', 'Morning', 'olive'), ('pm', 'A month of evenings with Spurgeon', 'Evening', 'clay')]:
        readings = []
        for day in range(1, 32):
            section = root.find(f'.//div2[@id="d01{day:02d}{suffix}"]')
            blocks = [e for e in section if e.tag in ('p', 'verse') and e.get('class') != 'crossref']
            readings.append(session(day, section.get('title'), blocks, section.findall('./scripCom'), f'https://ccel.org/ccel/spurgeon/morneve.{section.get("id")}.html', section.get('title')))
        plans.append(plan('spurgeon-' + ('morning' if suffix == 'am' else 'evening'), title, cover, 'C. H. Spurgeon', 'morneve', '31 complete January readings from Morning and Evening. Begin on any day and read at your own pace.', '5–10 min', tone, readings))
    root = load(directory, 'checkbook')
    month = root.find('.//div1[@title="The Month of January"]')
    groups = []
    for el in month:
        if el.tag == 'p' and el.get('class') == 'Date':
            groups.append([el, []])
        elif groups:
            groups[-1][1].append(el)
    readings = []
    for day, (date, nodes) in enumerate(groups, 1):
        title = next(text(e) for e in nodes if e.tag == 'h3')
        quote = next(e for e in nodes if e.get('class') == 'VerseQuote')
        readings.append(session(day, title, [e for e in nodes if e.tag in ('p', 'verse')], quote.findall('.//scripRef'), f'https://ccel.org/ccel/spurgeon/checkbook.iii.html#{date.get("id")}', text(date)))
    assert len(readings) == 31
    plans.append(plan('faith-checkbook', 'Faith’s Checkbook: a month of promises', 'Promises', 'C. H. Spurgeon', 'checkbook', '31 complete January readings from Faith’s Checkbook, with their original Scripture references. Start anytime.', '5–10 min', 'gold', readings))
    for work, title, cover, description, tone in [('waiting', 'Waiting on God', 'Waiting', 'Andrew Murray’s complete 31-day devotional, one original chapter each day.', 'olive'), ('working', 'Working for God', 'Working', 'Andrew Murray’s complete 31-day sequel to Waiting on God, one original chapter each day.', 'clay')]:
        root = load(directory, work)
        sections = [e for e in root.findall('.//div1') if re.match(r'^\d+\.' if work == 'waiting' else r'^[IVX]+\.', e.get('title', ''))]
        assert len(sections) == 31
        readings = []
        for day, section in enumerate(sections, 1):
            nodes = list(section)
            quote_index = next(i for i, e in enumerate(nodes) if e.findall('.//scripRef'))
            refs = []
            for el in nodes[quote_index:]:
                if el.tag != 'p' or not text(el):
                    continue
                if refs and not text(el).startswith(('‘', "'", '“', '"')):
                    break
                refs.extend(el.findall('.//scripRef'))
            # Explicitly reviewed reference fixes; never rewrite the devotional itself.
            entry = session(day, re.sub(r'^(?:\d+|[IVX]+)\.\s*', '', section.get('title')), [e for e in nodes[quote_index:] if e.tag in ('p', 'h3')], refs, f'https://ccel.org/ccel/murray/{work}.{section.get("id")}.html', f'Chapter {day}')
            if work == 'waiting' and day == 31:
                entry['passages'] = [{'book': 'PSA', 'chapter': 62, 'verse': 5, 'endVerse': 6}]
                entry['referenceNote'] = 'The source prints Isaiah 62:5–6; its quoted words are from Psalm 62:5–6. The reading link follows the quotation.'
            if work == 'working' and day == 1:
                entry['passages'] = [{'book': 'ISA', 'chapter': 40, 'verse': 31, 'endVerse': 31}, {'book': 'ISA', 'chapter': 64, 'verse': 4, 'endVerse': 4}]
            if work == 'working' and day == 6:
                entry['passages'][0]['chapter'] = 4
                entry['referenceNote'] = 'The source prints John 5:34; its first quotation is John 4:34. The reading link follows the quotation.'
            if work == 'working' and day == 30:
                entry['passages'] = [{'book': 'REV', 'chapter': 2}, {'book': 'REV', 'chapter': 3}]
                entry['referenceNote'] = 'This chapter discusses the letters in Revelation 2–3. Both chapters are included for context.'
            readings.append(entry)
        plans.append(plan('murray-' + work, title, cover, 'Andrew Murray', work, description, '10–15 min', tone, readings))
    for study in plans:
        for reading in study['sessions']:
            for passage in reading['passages']:
                passage['bookName'] = NAMES[passage['book']]
    output = '// Generated by scripts/import-devotionals.py from pinned public-domain CCEL texts.\nexport const devotionalPlans = ' + json.dumps(plans, ensure_ascii=False, indent=1) + ';\n'
    (ROOT / 'devotional-plans.js').write_text(output)
    manifest = {'retrieved': '2026-11-30', 'edition': 'Historical English text; no modern adaptation', 'sources': [{'work': name, 'url': f'https://ccel.org/ccel/{author[0]}/{author}/{name}.xml', 'sha256': sha, 'selection': 'January 1–31, morning and evening' if name == 'morneve' else 'January 1–31' if name == 'checkbook' else 'All 31 numbered devotional chapters', 'rights': 'Public Domain' if name != 'checkbook' else 'Original 1888 work; public domain in the United States. No modern edition used.'} for name, (author, sha) in SOURCES.items()]}
    (ROOT / 'docs/devotional-sources.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(f'Imported {len(plans)} plans, {sum(len(p["sessions"]) for p in plans)} complete devotional readings.')

if __name__ == '__main__':
    main(Path(sys.argv[1]))
