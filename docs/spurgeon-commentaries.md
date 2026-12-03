# Spurgeon commentaries

Two locally bundled public-domain collections join the provider commentaries in the existing Study chooser. All requests still go through `/api/bible`; the browser cannot supply arbitrary source URLs. No database migration is needed.

| ID | Source | Imported coverage | Presentation |
| --- | --- | --- | --- |
| `spurgeon-treasury` | CrossWire TDavid 2.1 (2022-06-05), `DistributionLicense=Public Domain`; its TextSource is the Spurgeon Archive | 150 Psalm chapters | Full available chapter notes: introductions, Spurgeon’s exposition, attributed quotations from other writers, preaching hints and bibliographies. Each is explicitly labeled **Chapter commentary**, available from any verse in that Psalm. |
| `spurgeon-expositions` | SermonIndex’s downloadable MyBible module, explicitly designated Public Domain in its embedded metadata and source page | 997 source records across 639 chapters in 59 books, including every Matthew chapter | 975 passage entries keep their explicit verse ranges and any overlaps; 22 verse-zero introductions appear in a collapsible chapter introduction. |

These are historical source transcriptions, not newly written interpretations. Markup is converted to plain text; paragraphs and line breaks are normalized. Original words and existing transcription mistakes are retained. Reader code escapes every imported string before rendering. The Treasury contains other authors’ quotations under their original attributions; it is not all Spurgeon’s own prose. The collected expositions include sermons as well as shorter Scripture readings and Matthew commentary; they do not cover every verse of every book. Matthew is included in this collection, rather than duplicated as a third copy in the chooser.

## Source limitations

The TDavid source has known inherited transcription and navigation artifacts, including a misplaced `Job 42:15` continuation reference in Psalm 119 and absent exposition on its first verse. Importing a chapter does **not** assert a complete or corrected critical edition of every section. We preserve the supplied chapter text and do not invent replacements or silently repair it. The source links let readers consult the original transcription. Psalm 119’s chapter response is about 1.45 MB, below the function response limit.

## Reproduce the import

`docs/spurgeon-sources.json` pins exact download URLs and SHA-256 digests for both archives and the KJV Psalm metadata used only to count verses. Download those three files into one temporary directory, then run:

```sh
python scripts/import-spurgeon.py /path/to/downloads
npm run check
npm run build
```

The importer uses only Python’s standard library. A source digest mismatch stops it before any output writes; review new source material before changing pins. It reads SWORD zCom4 compressed blocks via their little-endian block index and the embedded OSIS chapter markers. It reads the MyBible archive through a temporary SQLite database. Book IDs use the explicit MyBible canonical mapping, including `SNG` in our API and `SOS` in SermonIndex source links. Generated chapter files and the catalog live in `data/commentaries/`.

`api/bible.js` serves the bundled works before trying the external provider and merges their catalog entries with the existing provider list. If the external catalog is unavailable, the two bundled choices remain available, with a short catalog cache lifetime so other works return promptly. Vercel’s function `includeFiles` rule packages the data; it is not loaded into the browser bundle or the static build. Explicit source ranges allow overlapping notes and avoid extending a passage into gaps. Existing provider entries without `endVerse` retain the existing next-section behavior.

Tests cover the entire imported corpus, source-entry counts and IDs, missing coverage, provider outage behavior, merged catalog discovery, overlapping ranges, passage gaps, source links and escaping.

## Chapter-specific chooser

`/api/bible?path=available_commentaries/BOOK/CHAPTER.json` checks the bundled and provider collections for actual chapter notes or an introduction. Missing (404) and empty chapter responses are excluded. A selected author remains selected when available; otherwise Study selects the first available author. Filtering is per chapter, so an author can still have gaps at individual verses.

The lightweight result is cached at the CDN for one day and in the browser for the session. Concurrent checks for the same chapter share a browser request. Incomplete checks report that some sources could not be checked and offer a retry; these responses are not cached. Every upstream request uses the existing restricted Bible proxy with fixed provider URLs and validated resource paths.
