#!/usr/bin/env python3
"""Build data/gear-tiers.json: every modifier that can roll on each kind of gear, with its tiers.

The Gear check uses it to say how good a roll is ("tier 2 of 8, best 45"), and to find the tier of an
item copied with plain Ctrl+C, which leaves tiers out. Everything comes from the game files (read-only):

    node tools/game-data/dump.mjs <work> Mods Stats Tags BaseItemTypes ItemClasses ArmourTypes
    node <guide>/tools/game-data/vendor-regex/statdesc.mjs <reader dist> <game folder> <work>/stat_descriptions.txt
    python -I tools/game-data/make_gear_tiers.py <work> data/gear-tiers.json

The script also copies the item type files it needs (Metadata/Items/.../*.it, where each kind of item
gets its spawn tags) into <work>/it with get-files.mjs.

Output:
  patch     the game version, if given with --patch
  read      the day the game files were read
  classes   { item class: { bases: { name: [drop level, armour, evasion, energy shield] },
                            mods: { "P|line / line": [[item level, [low, high], ...], ...] } } }
            One entry per modifier: P or S (prefix or suffix), then its lines as stats ("+#% to Cold
            Resistance"), joined with " / ". Its tiers run best first; each has the item level it needs and
            the shown low and high of every # in order.
"""
import collections
import datetime
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
GEN = {1: 'P', 2: 'S'}
GEAR = ['Amulets', 'Rings', 'Belts', 'Gloves', 'Boots', 'Body Armours', 'Helmets', 'Shields', 'Tower Shields',
        'Crest Shields', 'Bucklers', 'Foci', 'Quivers', 'Wands', 'Sceptres', 'Staves', 'Quarterstaves', 'Bows',
        'Crossbows', 'Spears', 'One Hand Maces', 'Two Hand Maces', 'Daggers', 'Claws', 'One Hand Swords',
        'Two Hand Swords', 'One Hand Axes', 'Two Hand Axes', 'Talismans', 'Flails', 'Traps', 'Jewels']


def load(work, name):
    return json.loads((work / 'raw' / f'{name}.json').read_text(encoding='utf-8'))


def read_text(p):
    b = p.read_bytes()
    return b.decode('utf-16') if b[:2] in (b'\xff\xfe', b'\xfe\xff') else b.decode('utf-8', 'replace')


def item_type_tags(work, parents):
    """Tags each item type file gives (with everything it extends), fetching files as needed."""
    itdir = work / 'it'
    itdir.mkdir(exist_ok=True)
    info = {}                       # path -> (tags, extends)
    todo = set(parents)
    while todo:
        missing = {p for p in todo if not (itdir / (p.split('/')[-1] + '.it')).is_file()}
        if missing:
            lst = work / 'itlist.json'
            lst.write_text(json.dumps({str(i): p + '.it' for i, p in enumerate(sorted(missing))}), encoding='utf-8')
            subprocess.run(['node', str(HERE / 'get-files.mjs'), str(lst), str(itdir)], check=True,
                           stdout=subprocess.DEVNULL)
        nxt = set()
        for p in todo:
            f = itdir / (p.split('/')[-1] + '.it')
            if not f.is_file():
                info[p] = ([], None)
                continue
            t = read_text(f)
            tags = re.findall(r'^\s*tag\s*=\s*"([^"]+)"', t, re.M)
            ext = re.search(r'^extends\s+"([^"]+)"', t, re.M)
            ext = ext.group(1) if ext and ext.group(1) != 'nothing' else None
            info[p] = (tags, ext)
            if ext and ext not in info:
                nxt.add(ext)
        todo = nxt - set(info)

    def chain(p, seen=()):
        if not p or p in seen or p not in info:
            return []
        tags, ext = info[p]
        return tags + chain(ext, seen + (p,))
    return {p: chain(p) for p in parents}


def display(s):
    """Game markup to shown text: [Tag|Shown] -> Shown, [Tag] -> Tag."""
    return re.sub(r'\[([^\]|]*)\|([^\]]*)\]|\[([^\]]*)\]',
                  lambda m: m.group(2) if m.group(2) is not None else m.group(3), s)


def stat_blocks(path):
    """The English stat descriptions: a list of { ids, variants: [(conditions, text, handlers)] }."""
    lines = path.read_text(encoding='utf-8').splitlines()
    out, i, n = [], 0, len(lines)
    while i < n:
        if lines[i].strip() != 'description':
            i += 1
            continue
        j = i + 1
        head = lines[j].split()
        try:
            cnt = int(head[0])
            vc = int(lines[j + 1].strip())
        except (ValueError, IndexError):
            i = j
            continue
        ids = head[1:1 + cnt]
        variants = []
        for k in range(vc):
            ln = lines[j + 2 + k]
            m = re.match(r'\s*(.*?)\s*"(.*)"\s*(.*)$', ln)
            if not m:
                continue
            conds = m.group(1).split()
            hand = m.group(3).split()
            handlers = []
            for h in range(len(hand)):
                if not hand[h].isdigit() and h + 1 < len(hand) and hand[h + 1].isdigit():
                    handlers.append((hand[h], int(hand[h + 1])))
            variants.append((conds, display(m.group(2)), handlers))
        out.append({'ids': ids, 'variants': variants})
        i = j + 2 + vc
    return out


def cond_ok(c, v):
    if c == '#':
        return True
    if c.startswith('!'):
        return v != int(c[1:])
    if '|' in c:
        lo, hi = c.split('|')
        return (lo == '#' or v >= int(lo)) and (hi == '#' or v <= int(hi))
    return v == int(c)


SCALE = {'one_hundred': 100, 'ten': 10, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'twenty': 20,
         'fifty': 50, 'one_thousand': 1000, 'sixty': 60, 'twelve': 12, 'fifteen': 15}
UNKNOWN = collections.Counter()


def shown(v, handlers, idx):
    for name, at in handlers:
        if at != idx:
            continue
        if name == 'negate':
            v = -v
        elif name.startswith('divide_by_'):
            key = re.sub(r'_(\d+dp|if_required).*$', '', name[len('divide_by_'):])
            v = v / SCALE[key] if key in SCALE else v
            if key not in SCALE:
                UNKNOWN[name] += 1
        elif name.startswith('per_minute_to_per_second'):
            v = v / 60
        elif name.startswith('milliseconds_to_seconds'):
            v = v / 1000
        elif name.startswith('deciseconds_to_seconds') or name.startswith('locations_to_metres'):
            v = v / 10
        elif name in ('double', 'times_two'):
            v = v * 2
        elif name.startswith('canonical') or name in ('reminderstring', 'mod_value_to_item_class', 'tree_expansion_jewel_passive'):
            pass
        else:
            UNKNOWN[name] += 1
    return round(v, 2)


def template(text):
    """'{0:+d}% to Cold Resistance' -> '+#% to Cold Resistance'."""
    t = re.sub(r'\{\d*(?::\+?d)?\}', lambda m: '+#' if '+' in m.group(0) else '#', text)
    return re.sub(r'\s+', ' ', t).strip()


def line_reader(work, stats):
    """A function giving a mod's shown lines: [(stat text, [(low, high) per #])]."""
    blocks = stat_blocks(work / 'stat_descriptions.txt')
    by_stat = collections.defaultdict(list)
    for bl in blocks:
        for sid in bl['ids']:
            by_stat[sid].append(bl)

    def lines(m):
        """The mod's shown lines: [(stat text, [(low, high) per #])]."""
        have = {}
        for k in range(1, 7):
            s = m.get(f'Stat{k}')
            if s is not None:
                lo, hi = m.get(f'Stat{k}Value') or [0, 0]
                have[stats[s]['Id']] = (lo, hi)
        done, res = set(), []
        for sid in have:
            if sid in done:
                continue
            cands = by_stat.get(sid) or []
            if not cands:
                continue
            bl = max(cands, key=lambda b: (sum(1 for x in b['ids'] if x in have), -len(b['ids'])))
            done.update(x for x in bl['ids'] if x in have)
            vals = [have.get(x, (0, 0)) for x in bl['ids']]
            var = next((v for v in bl['variants'] if all(cond_ok(c, hi) for c, (lo, hi) in zip(v[0], vals))), None)
            if var is None:
                continue
            conds, text, handlers = var
            if not re.search(r'\{\d*', text):
                res.append((template(text), []))
                continue
            order = [int(x) for x in re.findall(r'\{(\d+)', text)] or [0]
            ranges = []
            for o in order:
                lo, hi = vals[o] if o < len(vals) else (0, 0)
                a, b = shown(lo, handlers, o + 1), shown(hi, handlers, o + 1)
                ranges.append([min(a, b), max(a, b)])
            res.append((template(text), ranges))
        return res
    return lines


def main():
    args = sys.argv[1:]
    patch = None
    if '--patch' in args:
        k = args.index('--patch')
        patch = args[k + 1]
        del args[k:k + 2]
    if len(args) != 2:
        sys.exit(__doc__)
    work, out = Path(args[0]), Path(args[1])
    mods, stats, tags = load(work, 'Mods'), load(work, 'Stats'), load(work, 'Tags')
    bases, classes, armour = load(work, 'BaseItemTypes'), load(work, 'ItemClasses'), load(work, 'ArmourTypes')
    tag_id = [t['Id'] for t in tags]
    defence = {a['BaseItemType']: (a['Armour'], a['Evasion'], a['EnergyShield']) for a in armour}

    gear = []
    for b in bases:
        if b['ItemClass'] is None or not b['Name'] or b['Name'].startswith('['):
            continue
        cls = classes[b['ItemClass']]['Name']
        if cls in GEAR:
            gear.append((b, cls))
    parent_tags = item_type_tags(work, sorted({b['InheritsFrom'] for b, _ in gear if b['InheritsFrom']}))

    lines = line_reader(work, stats)

    pool = collections.defaultdict(lambda: collections.defaultdict(dict))   # class -> key -> {(level, ranges)}
    class_bases = collections.defaultdict(dict)
    natural = [m for m in mods if m['Domain'] in (1, 11) and m['GenerationType'] in GEN]   # 11: jewels
    mod_lines = {}
    for b, cls in gear:
        own = [tag_id[t] for t in (b['Tags'] or [])]
        btags = set(own + parent_tags.get(b['InheritsFrom'], []) + ['default'])
        ar, ev, es = defence.get(b['_index'], (0, 0, 0))
        class_bases[cls][b['Name']] = [b['DropLevel'], ar, ev, es]
        for m in natural:
            w = None
            for t, v in zip(m['SpawnWeight_Tags'], m['SpawnWeight_Values']):
                if tag_id[t] in btags:
                    w = v
                    break
            if not w:
                continue
            if m['_index'] not in mod_lines:
                mod_lines[m['_index']] = lines(m)
            ls = mod_lines[m['_index']]
            if not ls:
                continue
            key = GEN[m['GenerationType']] + '|' + ' / '.join(t for t, _ in ls)
            fam = tuple(m.get('Families') or [])
            ranges = [r for _, rs in ls for r in rs]
            pool[cls][key][(m['Level'], json.dumps(ranges))] = fam

    result = {'patch': patch, 'read': datetime.date.today().isoformat(), 'classes': {}}
    for cls in GEAR:
        if cls not in class_bases:
            continue
        ms = {}
        for key, tiers in sorted(pool[cls].items()):
            rows = sorted(((lvl, json.loads(r)) for lvl, r in tiers), key=lambda x: (-x[0], [-a for p in x[1] for a in p]))
            ms[key] = [[lvl] + r for lvl, r in rows]
        result['classes'][cls] = {'bases': dict(sorted(class_bases[cls].items())), 'mods': ms}
    out.write_text(json.dumps(result, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    n = sum(len(c['mods']) for c in result['classes'].values())
    print(f'Wrote {out}: {len(result["classes"])} item classes, {n} modifiers ({out.stat().st_size // 1024} KB)')
    if UNKNOWN:
        print('Number formats not converted (shown as stored):', dict(UNKNOWN.most_common(10)))


if __name__ == '__main__':
    main()
