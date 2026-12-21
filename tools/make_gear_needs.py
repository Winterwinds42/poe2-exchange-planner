#!/usr/bin/env python3
"""Turn the build research into Build needs the Gear check can test items against.

    python -I tools/make_gear_needs.py <research folder> [<out file>]

The research folder (made by hand with Claude, kept on this PC only) holds:
  wanted-stats.json   the agents' Build needs per item class and Phase, plus the build list
  parsed/<build>.json the guides' example gear, per Stage (used for the defences each build's armour has)
data/gear-tiers.json (from tools/game-data/make_gear_tiers.py) gives every base's armour, evasion and energy
shield. The output (default tools/cache/gear-needs.json) stays on this PC: it is built from guide text.

What it does to each Build need:
  - stats become lists of game lines in lower case ("+#% to cold resistance"), so one need can be met by
    several lines: "+#% to Fire/Cold/Lightning Resistance" by any of the three or by all resistances;
  - must-haves (all of them, and "one of" groups) become groups that each need one line;
  - minimum rolls with a number or a tier become checks; goals and notes about uniques are dropped;
  - deal-breakers that name bases or defences become base checks ("must be a Sacramental Robe",
    "must have evasion"); "Has '<stat>'" becomes a stat to avoid; the rest stays as notes;
  - armour slots without a base deal-breaker take their defences from the guide's example items.
It prints what it could not turn into checks, so the wording can be fixed here.
"""
import collections
import datetime
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TIERS = ROOT / 'data' / 'gear-tiers.json'
PHASES = ('endgame', 'early-maps', 'campaign')
ARMOUR = {'Helmets', 'Body Armours', 'Gloves', 'Boots', 'Tower Shields', 'Crest Shields', 'Bucklers', 'Shields', 'Foci'}

# One research wording -> the game lines that meet it.
ELE = ['+#% to fire resistance', '+#% to cold resistance', '+#% to lightning resistance', '+#% to all elemental resistances']
ALIASES = {
    '+#% to fire/cold/lightning resistance': ELE,
    '+# to strength/dexterity/intelligence': ['+# to strength', '+# to dexterity', '+# to intelligence', '+# to all attributes'],
    'adds # to # fire/cold/lightning damage to attacks': ['adds # to # fire damage to attacks', 'adds # to # cold damage to attacks',
                                                          'adds # to # lightning damage to attacks'],
    'adds # to # fire/cold/lightning damage': ['adds # to # fire damage', 'adds # to # cold damage', 'adds # to # lightning damage'],
    'allies in your presence deal # to # added attack fire/cold/lightning/physical damage': [
        'allies in your presence deal # to # added attack fire damage', 'allies in your presence deal # to # added attack cold damage',
        'allies in your presence deal # to # added attack lightning damage',
        'allies in your presence deal # to # added attack physical damage'],
    'elemental dps (from adds # to # fire/cold/lightning damage)': ['adds # to # fire damage', 'adds # to # cold damage',
                                                                   'adds # to # lightning damage'],
    # Since 1.0, weapons (and hand wraps) roll "% increased Critical Hit Chance"; the guides' planner still shows the
    # old "+% to Critical Hit Chance", which no longer drops.
    '+#% to critical hit chance': ['+#% to critical hit chance', '#% increased critical hit chance'],
}
# Single resistances are also met by "all elemental resistances".
for one in ELE[:3]:
    ALIASES[one] = [one, ELE[3]]

# Deal-breakers about the base's defences -> the defences the item needs ("any" of them, or "pure" one only).
DEFENCE_BREAKERS = {
    'base without evasion (pure armour or pure energy shield)': {'any': ['ev']},
    'pure energy shield base (no evasion or armour)': {'any': ['ar', 'ev']},
    'not a pure energy shield base': {'pure': 'es'},
    'not a pure energy shield (intelligence) base': {'pure': 'es'},
    'no energy shield': {'any': ['es']},
    'base without energy shield': {'any': ['es']},
    'no energy shield (pure evasion or armour base)': {'any': ['es']},
    'no energy shield (not an energy shield base)': {'any': ['es']},
    'not an armour base': {'any': ['ar']},
    'not an armour base (guide wants as high armour as possible)': {'any': ['ar']},
    'not an armour shield base': {'any': ['ar']},
    'not an evasion (dexterity) base': {'any': ['ev']},
    'not an evasion/energy shield hybrid base': {'all': ['ev', 'es']},
}
NOT_A_BASE = re.compile(r'^(?:base is )?not (?:a |an )?(.+?)(?: base)?$', re.I)
HAS_STAT = re.compile(r"^has '(.+)'$", re.I)
NUM = re.compile(r'[-+]?\d+(?:\.\d+)?')


def norm(s):
    return re.sub(r'\s+', ' ', s.strip().lower())


def main():
    args = sys.argv[1:]
    if len(args) not in (1, 2):
        sys.exit(__doc__)
    src = Path(args[0])
    out = Path(args[1]) if len(args) > 1 else ROOT / 'tools' / 'cache' / 'gear-needs.json'
    research = json.loads((src / 'wanted-stats.json').read_text(encoding='utf-8'))
    tiers = json.loads(TIERS.read_text(encoding='utf-8'))['classes']
    labels = {}          # lower-case line -> the game's own capitals
    for c in tiers.values():
        for key in c['mods']:
            for ln in key[2:].split(' / '):
                labels.setdefault(norm(ln), ln)
    base_defence = {}
    for c in tiers.values():
        for name, (drop, ar, ev, es) in c['bases'].items():
            base_defence[name] = [k for k, v in (('ar', ar), ('ev', ev), ('es', es)) if v > 0]
    builds = research['builds']
    build_no = {b['slug']: i for i, b in enumerate(builds)}
    examples = {}        # (build, stage, class) -> [base names of rare example items]
    for f in sorted((src / 'parsed').glob('*.json')):
        rec = json.loads(f.read_text(encoding='utf-8'))
        for st in rec['stages']:
            for it in st['slots'].values():
                if it.get('rarity') == 'rare' and it.get('base'):
                    examples.setdefault((rec['slug'], st['name'], it['cls']), []).append(it['base'])

    unplaced = collections.Counter()

    def lines_for(stat):
        k = norm(stat)
        if k in ALIASES:
            return ALIASES[k]
        if k.startswith('base:') or 'total' in k or k == 'number of modifiers':
            return None                                   # a note such as "Base: Dualstring Bow", not a stat
        return [k]

    def group(stats, where):
        keys = []
        for s in stats:
            ls = lines_for(s)
            if ls is None:
                unplaced[f'{where}: {s}'] += 1
                continue
            keys += [x for x in ls if x not in keys]
        return keys

    classes = {}
    for cls, phases in research['classes'].items():
        needs = []
        bases_here = set(tiers.get(cls, {}).get('bases', {}))
        for ph in PHASES:
            for r in (phases.get(ph) or {}).get('rules', []):
                need = {'build': build_no[r['build']], 'stage': r['stage'], 'phase': ph,
                        'isRareUseful': bool(r.get('rareUseful')), 'unique': r.get('uniqueInstead')}
                if not need['isRareUseful']:
                    needs.append(need)
                    continue
                must = [g for g in (group([s], 'must') for s in r.get('mustAll') or []) if g]
                must += [g for g in (group(grp, 'must') for grp in r.get('mustAny') or []) if g]
                wanted = [g for g in (group([s], 'wanted') for s in r.get('wanted') or []) if g]
                mins, notes, avoid, base = [], [], [], None
                defence = None
                for m in r.get('minRolls') or []:
                    keys = group([m.get('stat', '')], 'min roll')
                    text = str(m.get('min', ''))
                    low = text.lower()
                    if not keys or any(w in low for w in ('unique', 'goal', 'total', 'together', 'corrupt', 'briarpatch',
                                                             'ullr', 'prized pain', 'palm of', 'on each', 'max roll')):
                        notes.append(f"{m.get('stat')}: {text}")
                        continue
                    t = re.match(r'tier (\d+)', low)
                    if t:
                        mins.append({'keys': keys, 'tier': int(t.group(1))})
                        continue
                    n = NUM.search(text)
                    if n:
                        mins.append({'keys': keys, 'value': abs(float(n.group(0)))})
                    else:
                        notes.append(f"{m.get('stat')}: {text}")
                for d in r.get('dealBreakers') or []:
                    k = norm(d)
                    if k in DEFENCE_BREAKERS:
                        defence = DEFENCE_BREAKERS[k]
                        continue
                    h = HAS_STAT.match(d.strip())
                    if h and lines_for(h.group(1)):
                        avoid.append(lines_for(h.group(1)))
                        continue
                    nb = NOT_A_BASE.match(d.strip())
                    if nb:
                        names = [x.strip() for x in re.split(r',\s*|\s+or\s+', nb.group(1)) if x.strip()]
                        names = [re.sub(r'^(?:a|an)\s+', '', x) for x in names]
                        if names and all(x in bases_here for x in names):
                            base = names
                            continue
                    notes.append(d)
                if defence is None and cls in ARMOUR:
                    seen = [set(base_defence.get(b, [])) for b in examples.get((r['build'], r['stage'], cls), [])]
                    seen = [s for s in seen if s]
                    if seen:
                        common = set.intersection(*seen) or set.union(*seen)
                        defence = {'any': sorted(common)}
                if base:
                    need['bases'] = base
                if defence:
                    need['defence'] = defence
                need.update({'must': must, 'wanted': wanted})
                if mins:
                    need['min'] = mins
                if avoid:
                    need['avoid'] = avoid
                if notes:
                    need['notes'] = notes
                needs.append(need)
        classes[cls] = needs
    used = {k for needs in classes.values() for n in needs for g in n.get('must', []) + n.get('wanted', []) for k in g}
    result = {
        'made': datetime.date.today().isoformat(),
        'source': 'Maxroll S and A tier league starter guides (research of ' + src.name.replace('build-research-', '') + ')',
        'builds': [{'id': b['slug'], 'name': b['build'], 'rank': b['rank']} for b in builds],
        'labels': {k: labels.get(k, k) for k in sorted(used)},
        'classes': classes,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=1, ensure_ascii=False), encoding='utf-8')
    n = sum(len(v) for v in classes.values())
    print(f'Wrote {out}: {len(builds)} builds, {len(classes)} item classes, {n} Build needs')
    unknown = sorted(k for k in used if k not in labels)
    if unknown:
        print(f'{len(unknown)} stats are not on any normal drop (crafted, league or unique-only lines), kept as they are:')
        for k in unknown:
            print('   ', k)
    if unplaced:
        print('Not stats, kept out of the checks:')
        for k, c in unplaced.most_common():
            print(f'    {c} x {k}')


if __name__ == '__main__':
    main()
