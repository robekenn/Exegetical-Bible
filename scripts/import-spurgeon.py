#!/usr/bin/env python3
"""Import pinned public-domain Spurgeon text. Usage: python scripts/import-spurgeon.py INPUT_DIR"""
import hashlib
import json
import re
import sqlite3
import struct
import sys
import tempfile
import zipfile
import zlib
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/commentaries'

class PlainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in ('p', 'br', 'title', 'l', 'lb') or (tag == 'div' and dict(attrs).get('type') == 'x-p'):
            self.parts.append('\n\n')
    def handle_endtag(self, tag):
        if tag in ('p', 'title', 'l'):
            self.parts.append('\n\n')
    def handle_data(self, data):
        self.parts.append(data)

def plain(markup):
    p = PlainText()
    p.feed(markup)
    text = '\n\n'.join(re.sub(r'\s+', ' ', line).strip() for line in ''.join(p.parts).split('\n\n') if line.strip())
    # A few SWORD headings contain entity-escaped OSIS markup.
    if re.search(r'</?(?:p|div|hi|script|reference)\b', text, re.I):
        clean = PlainText()
        clean.feed(text)
        text = '\n\n'.join(re.sub(r'\s+', ' ', line).strip() for line in ''.join(clean.parts).split('\n\n') if line.strip())
    return text

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')

def main():
    inputs = Path(sys.argv[1])
    for source in json.loads((ROOT / 'docs/spurgeon-sources.json').read_text())['sources']:
        assert hashlib.sha256((inputs / source['file']).read_bytes()).hexdigest() == source['sha256'], source['file'] + ': source changed; review before repinning'
    counts = {int(c['chapter']): len(c['verses']) for c in json.loads((inputs / 'Psalms.json').read_text())['chapters']}
    catalog = [
        dict(id='spurgeon-treasury', name='Spurgeon — The Treasury of David (Psalms)', website='https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TDavid', licenseUrl='https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TDavid', licenseNotice='Public-domain original text. CrossWire TDavid 2.1, from the Spurgeon Archive. Chapter notes include Spurgeon’s exposition, quotations attributed to other writers, preaching hints and bibliographies. Formatting normalized. Source coverage varies.'),
        dict(id='spurgeon-expositions', name='Spurgeon — Commentary and Expositions (including Matthew)', website='https://sermonindex4.b-cdn.net/commentary/spurgeon/', licenseUrl='https://sermonindex4.b-cdn.net/commentary/spurgeon/', licenseNotice='Public-domain historical text, prepared by SermonIndex.net. Includes Matthew commentary, Scripture expositions and sermons. Original source ranges retained; formatting normalized. Coverage varies; this is not a complete commentary on every Bible verse.')
    ]
    chapters = [{}, {}]
    introductions = {}
    # Decode the documented SWORD zCom4 block index: offset, compressed size,
    # uncompressed size (three little-endian uint32 values). Use embedded OSIS
    # chapter markers, never guess the verse-index offsets.
    with zipfile.ZipFile(inputs / 'TDavid.zip') as z:
        prefix = 'modules/comments/zcom/tdavid/'
        idx, data = z.read(prefix + 'ot.bzs'), z.read(prefix + 'ot.bzz')
        blocks = []
        for pos in range(0, len(idx), 12):
            start, size, expected = struct.unpack_from('<III', idx, pos)
            raw = zlib.decompress(data[start:start + size])
            assert len(raw) == expected
            blocks.append(raw.decode('utf-8'))
        raw = ''.join(blocks)
    chunks = re.split(r'<chapter[^>]*sID="Ps\.(\d+)"[^>]*/>', raw)
    assert len(chunks) == 301
    for i in range(1, len(chunks), 2):
        chapter, markup = int(chunks[i]), chunks[i + 1]
        text = plain(markup)
        assert len(text) > 100
        chapters[0][('PSA', chapter)] = [dict(type='verse', number=1, endVerse=counts[chapter], content=[text], label='Chapter commentary')]
    # MyBible uses fixed book numbers; gaps reserve deuterocanonical books.
    ids = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAH HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split()
    # Explicit canonical mapping avoids shifted IDs around the reserved books.
    mapping = dict(zip([10,20,30,40,50,60,70,80,90,100,110,120,130,140,150,160,190,220,230,240,250,260,290,300,310,330,340,350,360,370,380,390,400,410,420,430,440,450,460] + list(range(470, 731, 10)), ids))
    with zipfile.ZipFile(inputs / 'SI-SPURGEON.commentaries.zip') as z, tempfile.TemporaryDirectory() as temp:
        db = Path(temp) / 'source.sqlite'
        db.write_bytes(z.read('SI-SPURGEON.commentaries.SQLite3'))
        with sqlite3.connect(db) as conn:
            rows = conn.execute('SELECT * FROM commentaries ORDER BY book_number, chapter_number_from, verse_number_from, verse_number_to, rowid').fetchall()
        assert len(rows) == 997
        for book, ch, first, end_ch, last, html in rows:
            assert ch == end_ch and 0 <= first <= last <= 176
            book_id = mapping[book]
            text = plain(html)
            assert text
            if first == last == 0:
                introductions.setdefault((book_id, ch), []).append(text)
                chapters[1].setdefault((book_id, ch), [])
                continue
            chapters[1].setdefault((book_id, ch), []).append(dict(type='verse', number=first, endVerse=last, content=[text]))
    for work, dataset in zip(catalog, chapters):
        work.update(language='eng', textDirection='ltr', numberOfBooks=len({key[0] for key in dataset}), totalNumberOfChapters=len(dataset))
        for (book, chapter), entries in dataset.items():
            write(OUT / work['id'] / book / f'{chapter}.json', dict(commentary=work, book=dict(id=book), chapter=dict(number=chapter, content=entries, introduction=introductions.get((book, chapter), []) if work['id'] == 'spurgeon-expositions' else []), sourceUrl=(f"https://sermonindex4.b-cdn.net/commentary/spurgeon/{'SOS' if book == 'SNG' else book}/{chapter}" if work['id'] == 'spurgeon-expositions' else work['website'])))
    write(OUT / 'catalog.json', dict(commentaries=catalog))
    print([(w['id'], len(d), sum(len(e) for e in d.values())) for w,d in zip(catalog,chapters)])

if __name__ == '__main__':
    main()
