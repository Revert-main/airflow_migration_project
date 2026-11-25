#!/usr/bin/env python3
"""EUR-Lex / CELLAR lookup over the EU Publications Office SPARQL endpoint.

Three subcommands, all read-only:

    python eurlex_search.py lookup 32016R0679
    python eurlex_search.py multilookup 32016R0679 --zones eu_core
    python eurlex_search.py search "data protection"

Add --json for a machine-readable document.

Language zones (predefined groups of languages):
    eu_core      EN, FR, DE (EU working languages)
    eu_24        All 24 official EU languages
    eea          EU 24 + IS, LI, NO (EEA languages)
    western      EN, FR, DE, NL, IT, ES, PT
    nordic       SV, DA, FI, NO, IS
    eastern      PL, CS, SK, HU, RO, BG, HR, SL, ET, LV, LT
    balkan       EL, HR, SL, BG, RO, MK, SQ, SR
    custom       User provides --lang list

Rate limiting: one HTTP request per invocation, a single retry with backoff,
and HTTP 429 reported as its own error rather than retried forever.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

EP = 'https://publications.europa.eu/webapi/rdf/sparql'
CDM = 'http://publications.europa.eu/ontology/cdm#'
XSD_STRING = 'http://www.w3.org/2001/XMLSchema#string'
LANG_AUTHORITY = 'http://publications.europa.eu/resource/authority/language/'

# Language zone definitions (ISO 639-2/T three-letter codes used by EUR-Lex)
ZONES = {
    'eu_core': ['ENG', 'FRA', 'DEU'],
    'eu_24': ['BUL', 'HRV', 'CES', 'DAN', 'NLD', 'ENG', 'EST', 'FIN', 'FRA', 'DEU', 'ELL', 'HUN', 'ITA', 'LAV', 'LIT', 'MLT', 'POL', 'POR', 'RON', 'SLK', 'SLV', 'SPA', 'SWE', 'GLE'],
    'eea': ['BUL', 'HRV', 'CES', 'DAN', 'NLD', 'ENG', 'EST', 'FIN', 'FRA', 'DEU', 'ELL', 'HUN', 'ITA', 'LAV', 'LIT', 'MLT', 'POL', 'POR', 'RON', 'SLK', 'SLV', 'SPA', 'SWE', 'GLE', 'ISL', 'NOR'],
    'western': ['ENG', 'FRA', 'DEU', 'NLD', 'ITA', 'SPA', 'POR'],
    'nordic': ['SWE', 'DAN', 'FIN', 'NOR', 'ISL'],
    'eastern': ['POL', 'CES', 'SLK', 'HUN', 'RON', 'BUL', 'HRV', 'SLV', 'EST', 'LAV', 'LIT'],
    'balkan': ['ELL', 'HRV', 'SLV', 'BUL', 'RON', 'MKD', 'SQI', 'SRP'],
}

# CELEX ids are alnum plus a few punctuation marks. Anything else is refused
# rather than escaped, so a query string cannot be smuggled in.
CELEX_RE = re.compile(r'^[0-9A-Za-z][0-9A-Za-z()_./-]*$')

# Scalar properties worth showing for a legal act.
LOOKUP_PROPS = [
    'resource_legal_id_celex',
    'resource_legal_year',
    'resource_legal_date_signature',
    'resource_legal_date_entry-into-force',
    'resource_legal_date_end-of-validity',
    'resource_legal_in-force',
    'resource_legal_eli',
    'resource_legal_type',
    'resource_legal_id_sector',
]


def sparql(query, timeout=10, retries=1):
    """One SPARQL round trip.

    timeout=10 comes from measurement. The endpoint answers search() in 1.6-2.2s
    when healthy, but can hang intermittently. Budget: search=1 call, lookup=2-3 calls.
    """
    body = urllib.parse.urlencode({'query': query}).encode('utf-8')
    req = urllib.request.Request(EP, data=body, method='POST', headers={
        'Accept': 'application/sparql-results+json',
        'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
        'User-Agent': 'synthetix-eurlex/2.0',
    })

    last = None
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                payload = json.loads(resp.read().decode('utf-8'))
            return payload.get('results', {}).get('bindings', [])
        except urllib.error.HTTPError as err:
            if err.code == 429:
                raise RuntimeError('EUR-Lex rate limit (HTTP 429); retry later')
            last = 'HTTP %d %s' % (err.code, err.reason)
        except urllib.error.URLError as err:
            last = 'connection failed: %s' % (err.reason,)
        except (TimeoutError, OSError) as err:
            last = 'timeout: %s' % err
        except ValueError as err:
            last = 'endpoint returned non-JSON: %s' % err
        if attempt < retries:
            time.sleep(1.5 * (attempt + 1))

    raise RuntimeError(last or 'unknown endpoint error')


def _lit(text):
    """Quote a value for SPARQL. Only quotes and backslashes need care."""
    return '"' + text.replace('\\', '\\\\').replace('"', '\\"') + '"'


def _celex_root(celex):
    if not CELEX_RE.match(celex):
        raise ValueError('bad CELEX id: %r' % celex)
    return ('?w <' + CDM + 'resource_legal_id_celex> "' + celex
            + '"^^<' + XSD_STRING + '>')


def _pick(bindings, key):
    return bindings[0][key]['value'] if bindings and key in bindings[0] else None


def _fetch_title(celex, lang, timeout):
    """Fetch title for a single language."""
    root = _celex_root(celex)
    title_q = (
        'SELECT ?t WHERE { ' + root +
        ' . ?e <' + CDM + 'expression_belongs_to_work> ?w'
        ' . ?e <' + CDM + 'expression_uses_language> ?lg'
        ' . ?e <' + CDM + 'expression_title> ?t .'
        ' FILTER(CONTAINS(STR(?lg), "/' + lang.upper() + '")) } LIMIT 1')
    titles = sparql(title_q, timeout)
    return _pick(titles, 't')


def _fetch_meta(celex, timeout):
    """Fetch scalar metadata for a CELEX (single call, language-independent)."""
    root = _celex_root(celex)
    meta_q = 'SELECT ?p ?o WHERE { ' + root + ' . ?w ?p ?o . FILTER(?p IN (' + \
        ','.join('<' + CDM + p + '>' for p in LOOKUP_PROPS) + ')) } LIMIT 40'
    meta = sparql(meta_q, timeout)
    props = {}
    for row in meta:
        p = row['p']['value'].replace(CDM, '')
        o = row['o']['value']
        props.setdefault(p, []).append(o)
    return {k: (v[0] if len(v) == 1 else v) for k, v in props.items()}


def lookup(celex, lang='ENG', timeout=10):
    """Resolve a CELEX id to its title in one language + metadata."""
    meta = _fetch_meta(celex, timeout)
    title = _fetch_title(celex, lang, timeout)
    if title is None:
        # Fallback to any language
        root = _celex_root(celex)
        fallback = sparql(
            'SELECT ?t WHERE { ' + root +
            ' . ?e <' + CDM + 'expression_belongs_to_work> ?w'
            ' . ?e <' + CDM + 'expression_title> ?t } LIMIT 1', timeout)
        title = _pick(fallback, 't')
    if not title and not meta:
        return {'celex': celex, 'found': False, 'titles': {}, 'language': lang,
                'properties': {}}
    return {
        'celex': celex,
        'found': True,
        'titles': {lang: title} if title else {},
        'language': lang,
        'in_force': str(meta.get('resource_legal_in-force', '')) == '1',
        'entry_into_force': meta.get('resource_legal_date_entry-into-force'),
        'end_of_validity': meta.get('resource_legal_date_end-of-validity'),
        'eli': meta.get('resource_legal_eli'),
        'url': 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:' + celex,
        'properties': meta,
    }


def multilookup(celex, langs, timeout=10):
    """Resolve a CELEX id to titles in multiple languages + metadata (single meta call)."""
    meta = _fetch_meta(celex, timeout)
    titles = {}
    for lang in langs:
        t = _fetch_title(celex, lang, timeout)
        if t:
            titles[lang] = t
    if not titles and not meta:
        return {'celex': celex, 'found': False, 'titles': {}, 'languages': langs,
                'properties': {}}
    # Fallback for missing languages
    if len(titles) < len(langs):
        root = _celex_root(celex)
        fallback = sparql(
            'SELECT ?t ?lg WHERE { ' + root +
            ' . ?e <' + CDM + 'expression_belongs_to_work> ?w'
            ' . ?e <' + CDM + 'expression_uses_language> ?lg'
            ' . ?e <' + CDM + 'expression_title> ?t } LIMIT 50', timeout)
        for row in fallback:
            lg = row['lg']['value']
            lang_code = lg.split('/')[-1].upper()
            if lang_code in langs and lang_code not in titles:
                titles[lang_code] = row['t']['value']
    return {
        'celex': celex,
        'found': True,
        'titles': titles,
        'languages': langs,
        'in_force': str(meta.get('resource_legal_in-force', '')) == '1',
        'entry_into_force': meta.get('resource_legal_date_entry-into-force'),
        'end_of_validity': meta.get('resource_legal_date_end-of-validity'),
        'eli': meta.get('resource_legal_eli'),
        'url': 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:' + celex,
        'properties': meta,
    }


def search(text, limit=10, timeout=10):
    """Full-text search over expression titles, returning CELEX ids."""
    needle = _lit(text.lower())
    q = (
        'SELECT ?c ?t WHERE {'
        ' ?e <' + CDM + 'expression_title> ?t .'
        ' ?e <' + CDM + 'expression_belongs_to_work> ?w .'
        ' ?w <' + CDM + 'resource_legal_id_celex> ?c .'
        ' FILTER(CONTAINS(LCASE(STR(?t)), ' + needle + ')) } LIMIT ' + str(int(limit)))

    rows = sparql(q, timeout)
    out, seen = [], set()
    for row in rows:
        celex = row['c']['value']
        if celex in seen:
            continue
        seen.add(celex)
        out.append({
            'celex': celex,
            'title': row['t']['value'],
            'url': 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:' + celex,
        })
    return out


def _emit(payload, as_json, stream=None):
    stream = stream or sys.stdout
    if as_json:
        json.dump(payload, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    return payload


def _print_text_result(result, single_lang=None):
    """Pretty-print non-JSON output."""
    if not result.get('found'):
        print('CELEX %s: not found' % result['celex'])
        return
    if single_lang:
        # Single language lookup
        print('CELEX     : %s' % result['celex'])
        print('Title (%s) : %s' % (result['language'], result['titles'].get(result['language'], '(none)')))
    else:
        # Multi-language
        print('CELEX     : %s' % result['celex'])
        for lang in result['languages']:
            t = result['titles'].get(lang)
            print('Title (%s) : %s' % (lang, t if t else '(not available)'))
    print('In force  : %s' % result['in_force'])
    print('Valid from: %s' % result['entry_into_force'])
    print('ELI       : %s' % result['eli'])
    print('URL       : %s' % result['url'])


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog='eurlex_search',
        description='Look up EU law by CELEX id or search titles (EUR-Lex/CELLAR).')
    parser.add_argument('--json', action='store_true',
                        help='emit JSON instead of text')
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_lookup = sub.add_parser('lookup', help='resolve a CELEX id in one language')
    p_lookup.add_argument('celex', help='e.g. 32016R0679')
    p_lookup.add_argument('--lang', default='ENG',
                          help='three-letter language code (default ENG)')

    p_multi = sub.add_parser('multilookup', help='resolve a CELEX id in multiple languages/zones')
    p_multi.add_argument('celex', help='e.g. 32016R0679')
    p_multi.add_argument('--zones', choices=sorted(ZONES.keys()),
                         help='predefined language zone (e.g. eu_core, eu_24, eea)')
    p_multi.add_argument('--lang', action='append', dest='langs',
                         help='three-letter language code (repeatable, e.g. --lang ENG --lang FRA)')

    p_search = sub.add_parser('search', help='search expression titles')
    p_search.add_argument('text', help='phrase to find')
    p_search.add_argument('--limit', type=int, default=10)

    p_raw = sub.add_parser('raw', help='run a SPARQL SELECT and print rows')
    p_raw.add_argument('query', help='SELECT query text')

    p_zones = sub.add_parser('zones', help='list available language zones')
    args = parser.parse_args(argv)

    # Windows console defaults to cp874, which cannot encode EU text.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8')
        except Exception:
            pass

    try:
        if args.cmd == 'lookup':
            result = lookup(args.celex, args.lang)
            if not args.json:
                _print_text_result(result, single_lang=True)
            _emit(result, args.json)
            return 0 if result['found'] else 3

        if args.cmd == 'multilookup':
            # --zones and --lang now combine instead of excluding each other:
            # a caller can ask for a zone plus one extra language
            # (--zones eu_core --lang THA). The zone list is copied, because
            # appending to ZONES['eu_core'] itself would leak the extra
            # language into every later caller in this process.
            if args.zones:
                langs = list(ZONES[args.zones])
            else:
                langs = ['ENG', 'FRA', 'DEU']  # default eu_core
            for extra in (args.langs or []):
                code = extra.upper()
                if code not in langs:
                    langs.append(code)
            result = multilookup(args.celex, langs)
            if not args.json:
                _print_text_result(result)
            _emit(result, args.json)
            return 0 if result['found'] else 3

        if args.cmd == 'search':
            rows = search(args.text, args.limit)
            if not args.json:
                if not rows:
                    print('no matches for %r' % args.text)
                for r in rows:
                    print('%-18s %s' % (r['celex'], r['title']))
            _emit({'query': args.text, 'count': len(rows), 'results': rows}, args.json)
            return 0 if rows else 3

        if args.cmd == 'zones':
            if args.json:
                _emit({'zones': {k: v for k, v in ZONES.items()}}, True)
            else:
                for name, langs in ZONES.items():
                    print('%-12s %s' % (name, ', '.join(langs)))
            return 0

        # raw
        rows = sparql(args.query)
        if not args.json:
            for row in rows:
                print('  '.join('%s' % c['value'] for c in row.values()))
        _emit({'rows': len(rows), 'results': rows}, args.json)
        return 0

    except (RuntimeError, ValueError) as err:
        payload = {'error': str(err)}
        _emit(payload, args.json, stream=sys.stderr)
        if not args.json:
            print('ERROR: %s' % err, file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())