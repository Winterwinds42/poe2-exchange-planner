/* POE2 Exchange Planner: Gear check. Is an item from your stash worth a price check?
 *
 * Hover an item in the game and press Ctrl+Alt+C: the game copies its text, a Copied item. parseItem() reads
 * it: item class, base, item level, defences, sockets, quality, and each Modifier with its lines, tier and roll.
 * (Plain Ctrl+C copies less: no tiers and no prefix or suffix. checkItem() then finds tiers from the rolls.)
 *
 * checkItem() holds the item up to the Build needs of popular builds (tools/make_gear_needs.py, made on this
 * PC from build guides) and to the game's tier lists (data/gear-tiers.json), and gives a Verdict:
 *   check   worth a price check: one build's must-haves are met and its wanted stats rolled well
 *   maybe   a build could use it, but the rolls are weak or it only helps while levelling
 *   junk    none of the builds wants it: salvage it or sell it to a vendor
 *   unique, unidentified, other: not judged
 * Fit points: each rolled line (prefix or suffix) that a build wants adds its roll quality (1 for a top tier, 0.6
 * middle, 0.3 low), each line counted once; meeting a build's must-haves adds MUST_BONUS. Implicits and runes can meet
 * a must-have but add no points. The best build's points decide the Verdict.
 *
 * Plain JavaScript, no dependencies. window.PoeGearCheck in the page; require() in Node.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PoeGearCheck = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var CHECK_POINTS = 2.6;      // best fit at least this: worth a price check
  var MAYBE_POINTS = 1.6;      // at least this: maybe
  var MUST_BONUS = 0.5;        // meeting a build's must-haves (they are what make an item sell)
  var SELL_PHASES = ['endgame', 'early-maps'];
  var PHASE_LABEL = { endgame: 'endgame', 'early-maps': 'early maps', campaign: 'levelling' };

  var C_ = 'Metadata/Items/Currency/';
  var ARTIFICER = C_ + 'CurrencyAddEquipmentSocket';
  var ARMOUR_Q = C_ + 'CurrencyArmourQuality', WEAPON_Q = C_ + 'CurrencyWeaponQuality', CASTER_Q = C_ + 'CurrencyMagicQuality';
  var ARMOUR_CLASSES = ['Helmets', 'Body Armours', 'Gloves', 'Boots', 'Shields', 'Tower Shields', 'Crest Shields', 'Bucklers'];
  var CASTER_CLASSES = ['Wands', 'Staves', 'Sceptres'];
  var MARTIAL_CLASSES = ['Bows', 'Crossbows', 'Quarterstaves', 'Spears', 'One Hand Maces', 'Two Hand Maces', 'Daggers', 'Claws',
                         'One Hand Swords', 'Two Hand Swords', 'One Hand Axes', 'Two Hand Axes', 'Talismans', 'Flails', 'Traps'];

  function norm(s) { return String(s).replace(/\s+/g, ' ').trim().toLowerCase(); }

  /**
   * One modifier line as a Stat: "+38(36-40)% to Lightning Resistance" ->
   * { text: '+38% to Lightning Resistance', stat: '+#% to Lightning Resistance', key: (lower case), values: [38] }
   */
  function statLine(line) {
    var t = String(line).replace(/\s*\((?:augmented|rune|implicit|crafted|enchant|enchanted|fractured|desecrated|mutated|unmet|corrupted)\)\s*$/i, '');
    t = t.replace(/([+-]?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, '$1');
    var values = [];
    var stat = t.replace(/[+-]?\d+(?:\.\d+)?/g, function (m) {
      values.push(Math.abs(+m));
      return /^[+-]/.test(m) ? '+#' : '#';
    }).replace(/\s+/g, ' ').trim();
    return { text: t.trim(), stat: stat, key: norm(stat), values: values };
  }

  var SUFFIX_KIND = { implicit: 'implicit', rune: 'rune', enchant: 'enchant', enchanted: 'enchant', crafted: 'crafted',
                      fractured: 'fractured', desecrated: 'desecrated' };
  var KINDS = ['prefix', 'suffix', 'implicit', 'unique', 'enchant', 'rune', 'corrupted'];
  // Lines that add Fit points: rolled prefixes and suffixes. Implicits come with the base, runes can be swapped.
  var ROLLED = ['prefix', 'suffix', 'explicit', 'other'];

  /** '{ Crafted Suffix Modifier "of the Polar Bear" (Tier: 3) — Elemental, Cold, Resistance }' -> parts. */
  function modifierHead(line) {
    var inner = line.replace(/^\{\s*/, '').replace(/\s*\}$/, '');
    var tags = [];
    var dash = inner.split(/\s+[—–]\s+/);
    if (dash.length > 1) { tags = dash.slice(1).join(' ').split(/,\s*/); inner = dash[0]; }
    var m = /^(.*?)\s*Modifier\b(?:\s+"([^"]*)")?(?:\s*\((?:Tier|Rank):\s*(\d+)\))?/i.exec(inner);
    var words = m ? m[1].trim().split(/\s+/).filter(Boolean) : [];
    var kind = 'other', source = [];
    words.forEach(function (w) {
      var lw = w.toLowerCase();
      if (KINDS.indexOf(lw) >= 0 && kind === 'other') kind = lw; else source.push(lw);
    });
    return { kind: kind, source: source.join(' '), name: m && m[2] || '', tier: m && m[3] ? +m[3] : 0, tags: tags, lines: [] };
  }

  /**
   * Read a Copied item. Returns null if the text isn't an item.
   * ItemModel: { itemClass, rarity, name, base, itemLevel, requiredLevel, quality, sockets, isCorrupted, isIdentified,
   *   isAdvanced (copied with Ctrl+Alt+C), defences { ar, ev, es }, weapon { physical: [lo, hi], elemental: [[lo, hi]],
   *   aps, crit } or null, grantsSkill, modifiers: [ModifierModel] }
   * ModifierModel: { kind (prefix, suffix, implicit, rune, enchant, unique, explicit when unknown, other), source
   *   (crafted, desecrated, fractured or ''), name, tier (1 best, 0 unknown), tags, lines: [statLine()] }
   */
  function parseItem(text) {
    var raw = String(text || '').replace(/\r/g, '');
    var lines = raw.split('\n').map(function (s) { return s.trim(); });
    if (!/^Item Class:/i.test(lines[0] || '')) return null;
    var item = { itemClass: lines[0].replace(/^Item Class:\s*/i, ''), rarity: '', name: '', base: '', itemLevel: 0,
                 requiredLevel: 0, quality: 0, sockets: 0, isCorrupted: false, isIdentified: true, isAdvanced: false,
                 defences: { ar: 0, ev: 0, es: 0 }, weapon: null, grantsSkill: '', modifiers: [] };
    var i = 1, head = [];
    for (; i < lines.length && lines[i] !== '--------'; i++) {
      var rm = /^Rarity:\s*(.+)$/i.exec(lines[i]);
      if (rm) item.rarity = rm[1].trim(); else if (lines[i]) head.push(lines[i]);
    }
    if (head.length >= 2) { item.name = head[0]; item.base = head[1]; }
    else { item.name = head[0] || ''; if (!/^magic$/i.test(item.rarity)) item.base = head[0] || ''; }

    var current = null, afterLevel = false, sectionHasMods = false;
    function weapon() { return item.weapon || (item.weapon = { physical: null, elemental: [], aps: 0, crit: 0 }); }
    function range(s) {
      return (s.match(/\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?/g) || []).map(function (r) { return r.split('-').map(function (x) { return +x; }); });
    }
    for (i += 1; i < lines.length; i++) {
      var ln = lines[i];
      if (ln === '--------') { current = null; sectionHasMods = false; continue; }
      if (!ln) continue;
      if (/^\{.*\}$/.test(ln)) {
        current = modifierHead(ln);
        item.modifiers.push(current);
        item.isAdvanced = true;
        sectionHasMods = true;
        continue;
      }
      if (/^\(.*\)$/.test(ln)) continue;                       // reminder text
      if (current) { current.lines.push(statLine(ln)); continue; }
      var m;
      if ((m = /^Item Level:\s*(\d+)/i.exec(ln))) { item.itemLevel = +m[1]; afterLevel = true; continue; }
      if ((m = /^Quality(?: \([^)]*\))?:\s*\+?(\d+)%/i.exec(ln))) { item.quality = +m[1]; continue; }
      if ((m = /^Armour:\s*(\d+)/i.exec(ln))) { item.defences.ar = +m[1]; continue; }
      if ((m = /^Evasion Rating:\s*(\d+)/i.exec(ln))) { item.defences.ev = +m[1]; continue; }
      if ((m = /^Energy Shield:\s*(\d+)/i.exec(ln))) { item.defences.es = +m[1]; continue; }
      if ((m = /^Physical Damage:\s*(.+)$/i.exec(ln))) { weapon().physical = range(m[1])[0] || null; continue; }
      if ((m = /^(?:Elemental|Fire|Cold|Lightning|Chaos) Damage:\s*(.+)$/i.exec(ln))) {
        weapon().elemental = weapon().elemental.concat(range(m[1])); continue;
      }
      if ((m = /^Critical (?:Hit|Strike) Chance:\s*([\d.]+)%/i.exec(ln))) { weapon().crit = +m[1]; continue; }
      if ((m = /^Attacks per Second:\s*([\d.]+)/i.exec(ln))) { weapon().aps = +m[1]; continue; }
      if ((m = /^Requires:\s*Level\s*(\d+)/i.exec(ln)) || (m = /^Level:\s*(\d+)/i.exec(ln))) { item.requiredLevel = +m[1]; continue; }
      if ((m = /^Sockets:\s*(.+)$/i.exec(ln))) { item.sockets = (m[1].match(/S/g) || []).length; continue; }
      if ((m = /^Grants Skill:\s*(.+)$/i.exec(ln))) { item.grantsSkill = m[1]; continue; }
      if (/^Corrupted$/i.test(ln)) { item.isCorrupted = true; continue; }
      if (/^Unidentified$/i.test(ln)) { item.isIdentified = false; continue; }
      if (/^(Note|Requirements|Stack Size|Charm Slots|Spirit|Block chance|Reload Time|Limit|Radius):/i.test(ln) || /:$/.test(ln)) continue;
      // Lines outside a { } heading: a plain Ctrl+C copy, or rune and enchant lines.
      var tag = /\((implicit|rune|enchant|enchanted|crafted|fractured|desecrated)\)\s*$/i.exec(ln);
      if (tag) {
        var k = SUFFIX_KIND[tag[1].toLowerCase()];
        var isSource = k === 'crafted' || k === 'fractured' || k === 'desecrated';
        item.modifiers.push({ kind: isSource ? 'explicit' : k, source: isSource ? k : '', name: '', tier: 0, tags: [], lines: [statLine(ln)] });
        continue;
      }
      if (afterLevel && !sectionHasMods && !item.isAdvanced && /\d|^Cannot\b/.test(ln) && !/^Place into|^Right click|^Can be/i.test(ln)) {
        item.modifiers.push({ kind: 'explicit', source: '', name: '', tier: 0, tags: [], lines: [statLine(ln)] });
      }
    }
    return item;
  }

  /** Physical and elemental damage per second, from the weapon's own lines (they include its modifiers). */
  function weaponDps(item) {
    var w = item && item.weapon;
    if (!w || !(w.aps > 0)) return null;
    var avg = function (r) { return r ? (r[0] + r[1]) / 2 : 0; };
    var ele = 0;
    (w.elemental || []).forEach(function (r) { ele += avg(r); });
    return { physical: avg(w.physical) * w.aps, elemental: ele * w.aps };
  }

  /** Index of one item class's tier lists by lower-case key, built once per tiers object. */
  function tierIndex(tiers, cls) {
    var c = tiers && tiers.classes && tiers.classes[cls];
    if (!c) return null;
    if (!c._index) {
      var idx = { byKey: {}, byLine: {} };
      Object.keys(c.mods).forEach(function (key) {
        var lk = norm(key);
        idx.byKey[lk] = c.mods[key];
        var lines = lk.slice(2).split(' / ');
        if (lines.length === 1) (idx.byLine[lines[0]] = idx.byLine[lines[0]] || []).push(c.mods[key]);
      });
      Object.defineProperty(c, '_index', { value: idx, enumerable: false });
    }
    return c._index;
  }

  /** Does a tier's ranges hold the line values? tier = [level, [lo, hi], ...] */
  function holds(tier, values) {
    for (var k = 0; k < values.length; k++) {
      var r = tier[k + 1];
      if (!r || values[k] < r[0] - 1e-9 || values[k] > r[1] + 1e-9) return false;
    }
    return values.length > 0;
  }

  /**
   * How good a modifier's roll is: { tier, of, best, quality }. tier 1 is best; of is how many tiers the item class
   * has; best is the top tier's [level, [lo, hi], ...]; quality is 1 (top tiers), 0.6 (middle) or 0.3 (low).
   */
  function rollQuality(mod, item, tiers) {
    var idx = tierIndex(tiers, item.itemClass);
    var list = null;
    var lineKeys = mod.lines.map(function (l) { return l.key; });
    if (idx) {
      if (mod.kind === 'prefix' || mod.kind === 'suffix') list = idx.byKey[mod.kind.charAt(0) + '|' + lineKeys.join(' / ')] || null;
      else if (mod.kind === 'explicit' && lineKeys.length === 1) {
        var cands = idx.byLine[lineKeys[0]] || [];
        if (cands.length === 1) list = cands[0];
        else list = cands.filter(function (L) { return L.some(function (t) { return holds(t, mod.lines[0].values); }); })[0] || null;
      }
    }
    var tier = mod.tier || 0;
    if (!tier && list) {
      var values = [].concat.apply([], mod.lines.map(function (l) { return l.values; }));
      for (var k = 0; k < list.length; k++) {
        if (holds(list[k], values)) { tier = k + 1; break; }
      }
    }
    var of = list ? list.length : 0;
    var quality;
    if (!tier) quality = 0.6;
    else if (of) quality = tier <= Math.max(1, Math.ceil(of * 0.3)) ? 1 : tier <= Math.ceil(of * 0.6) ? 0.6 : 0.3;
    else quality = tier <= 2 ? 1 : tier <= 4 ? 0.6 : 0.3;
    return { tier: tier, of: of, best: list ? list[0] : null, quality: quality };
  }

  /** For magic items and plain copies: the base is the longest known base name inside the item's name. */
  function findBase(item, tiers) {
    var c = tiers && tiers.classes && tiers.classes[item.itemClass];
    if (!c) return item.base;
    if (item.base && c.bases[item.base]) return item.base;
    var best = '';
    Object.keys(c.bases).forEach(function (b) {
      if ((item.name + ' ' + item.base).indexOf(b) >= 0 && b.length > best.length) best = b;
    });
    return best || item.base;
  }

  /** How many builds want each stat on one item class, in the phases items sell for: { key: count }. */
  function demand(needs, cls) {
    var list = needs && needs.classes && needs.classes[cls];
    if (!list) return {};
    if (!list._demand) {
      var by = {};
      list.forEach(function (n) {
        if (!n.isRareUseful || SELL_PHASES.indexOf(n.phase) < 0) return;
        (n.must || []).concat(n.wanted || []).forEach(function (g) {
          g.forEach(function (k) { (by[k] = by[k] || {})[n.build] = true; });
        });
      });
      var out = {};
      Object.keys(by).forEach(function (k) { out[k] = Object.keys(by[k]).length; });
      Object.defineProperty(list, '_demand', { value: out, enumerable: false });
    }
    return list._demand;
  }

  function defenceOk(rule, d) {
    if (!rule) return true;
    var has = function (k) { return d[k] > 0; };
    if (rule.pure) return has(rule.pure) && ['ar', 'ev', 'es'].every(function (k) { return k === rule.pure || !has(k); });
    if (rule.all) return rule.all.every(has);
    if (rule.any) return rule.any.some(has);
    return true;
  }
  var DEFENCE_NAME = { ar: 'armour', ev: 'evasion', es: 'energy shield' };
  function defenceText(rule) {
    if (rule.pure) return 'a pure ' + DEFENCE_NAME[rule.pure] + ' base';
    var list = (rule.all || rule.any).map(function (k) { return DEFENCE_NAME[k]; });
    return 'a base with ' + list.join(rule.all ? ' and ' : ' or ');
  }

  /**
   * Hold an item up to every Build need for its class. Returns VerdictModel:
   * { verdict, points, item, dps, lines: [LineModel], fits: [FitModel] (best per build and phase, best first),
   *   uniqueInstead: [names], reason (plain text) }
   * LineModel: { text, stat, key, values, kind, source, name, isRolled, tier, of, best, quality, wantedBy }
   * FitModel: { build, buildName, stage, phase, points, hits: [LineModel], mustText: [stat], minFailed: [text] }
   */
  function checkItem(item, needs, tiers) {
    if (!item) return { verdict: 'other', points: 0, item: item, lines: [], fits: [], reason: 'Not an item.' };
    item.base = findBase(item, tiers);
    var cls = item.itemClass;
    var rarity = norm(item.rarity);
    var lines = [];
    var wantedBy = demand(needs, cls);
    item.modifiers.forEach(function (mod) {
      var rq = rollQuality(mod, item, tiers);
      mod.lines.forEach(function (l) {
        lines.push({ text: l.text, stat: l.stat, key: l.key, values: l.values, kind: mod.kind, source: mod.source, name: mod.name,
                     isRolled: ROLLED.indexOf(mod.kind) >= 0, tier: rq.tier, of: rq.of, best: rq.best, quality: rq.quality,
                     wantedBy: wantedBy[l.key] || 0 });
      });
    });
    var out = { verdict: 'junk', points: 0, item: item, dps: weaponDps(item), lines: lines, fits: [], uniqueInstead: [], reason: '' };
    if (rarity === 'unique') { out.verdict = 'unique'; out.reason = 'Uniques are not judged here: price check it if you are not sure.'; return out; }
    if (!item.isIdentified) { out.verdict = 'unidentified'; out.reason = 'Identify it first.'; return out; }
    var list = needs && needs.classes && needs.classes[cls];
    if (['rare', 'magic', 'normal'].indexOf(rarity) < 0 || !list) {
      out.verdict = list ? 'other' : 'junk';
      out.reason = list ? 'Not gear.' : 'None of the builds uses ' + cls.toLowerCase() + '.';
      return out;
    }
    var buildName = function (n) { return needs.builds[n] ? needs.builds[n].name : 'build ' + n; };
    var byKey = {};                // every line, for must-haves and things to avoid
    lines.forEach(function (l) { if (!byKey[l.key] || byKey[l.key].quality < l.quality) byKey[l.key] = l; });
    var rolled = lines.filter(function (l) { return l.isRolled; });   // what adds points
    var bestFit = {};
    var uniques = {};
    list.forEach(function (n) {
      if (!n.isRareUseful) { if (n.unique && SELL_PHASES.indexOf(n.phase) >= 0) uniques[n.unique] = true; return; }
      if (n.bases && n.bases.indexOf(item.base) < 0) return;
      if (!defenceOk(n.defence, item.defences)) return;
      var find = function (g) { for (var k = 0; k < g.length; k++) if (byKey[g[k]]) return byKey[g[k]]; return null; };
      if ((n.must || []).some(function (g) { return !find(g); })) return;
      if ((n.avoid || []).some(function (g) { return find(g); })) return;
      var minFailed = [];
      (n.min || []).forEach(function (m) {
        var l = find(m.keys);
        if (!l) return;
        if (m.tier && l.tier && l.tier > m.tier) minFailed.push(l.stat + ': the guide wants tier ' + m.tier + ' or better');
        if (m.value && l.values.length && Math.max.apply(null, l.values) < m.value) minFailed.push(l.stat + ': the guide wants ' + m.value + ' or more');
      });
      if (minFailed.length) return;
      var used = [], points = 0;
      (n.wanted || []).concat(n.must || []).forEach(function (g) {
        rolled.forEach(function (l) {
          if (g.indexOf(l.key) >= 0 && used.indexOf(l) < 0) { used.push(l); points += l.quality; }
        });
      });
      if ((n.must || []).length) points += MUST_BONUS;
      var key = n.build + '|' + n.phase;
      if (!bestFit[key] || bestFit[key].points < points) {
        bestFit[key] = { build: n.build, buildName: buildName(n.build), stage: n.stage, phase: n.phase, points: Math.round(points * 10) / 10,
                         hits: used.sort(function (a, b) { return b.quality - a.quality; }),
                         mustText: (n.must || []).map(function (g) { var l = find(g); return l ? l.stat : g[0]; }) };
      }
    });
    var fits = Object.keys(bestFit).map(function (k) { return bestFit[k]; }).filter(function (f) { return f.hits.length; });
    fits.sort(function (a, b) {
      var sa = SELL_PHASES.indexOf(a.phase) >= 0 ? 1 : 0, sb = SELL_PHASES.indexOf(b.phase) >= 0 ? 1 : 0;
      return sb - sa || b.points - a.points || b.hits.length - a.hits.length;
    });
    out.fits = fits;
    out.uniqueInstead = Object.keys(uniques);
    var sell = fits.filter(function (f) { return SELL_PHASES.indexOf(f.phase) >= 0; });
    var levelling = fits.filter(function (f) { return f.phase === 'campaign'; });
    var top = sell[0] ? sell[0].points : 0;
    var topLevelling = levelling.reduce(function (a, f) { return Math.max(a, f.points); }, 0);
    out.points = top;
    if (top >= CHECK_POINTS) out.verdict = 'check';
    else if (top >= MAYBE_POINTS || topLevelling >= CHECK_POINTS) out.verdict = 'maybe';
    else out.verdict = 'junk';
    var buildsWanting = sell.filter(function (f) { return f.points >= MAYBE_POINTS; }).map(function (f) { return f.build; });
    buildsWanting = buildsWanting.filter(function (b, k) { return buildsWanting.indexOf(b) === k; });
    if (out.verdict === 'check' || out.verdict === 'maybe') {
      if (sell[0] && top >= MAYBE_POINTS) {
        out.reason = buildsWanting.length + ' of ' + needs.builds.length + ' builds could use it' +
          (out.verdict === 'maybe' ? ', but the rolls are not high' : '') + '.';
      } else {
        out.reason = 'Only helps while levelling.';
      }
    } else {
      out.reason = fits.length ? 'A build could use one or two of its lines, but not enough to sell.' :
        'No build in the list wants what it has' + (cls ? ' on ' + cls.toLowerCase() : '') + '.';
    }
    return out;
  }

  /** The lines worth ticking in the overlay's search: those the best fits count, best roll first. */
  function searchLines(result, most) {
    var seen = [], out = [];
    (result.fits || []).slice(0, 3).forEach(function (f) {
      f.hits.forEach(function (l) { if (seen.indexOf(l) < 0) { seen.push(l); out.push(l); } });
    });
    out.sort(function (a, b) { return b.quality - a.quality || b.wantedBy - a.wantedBy; });
    return out.slice(0, most || 6);
  }

  /**
   * What destroying it gives. Salvage Bench: 1 Artificer's Shard per socket, 1 quality currency per 5% quality
   * (armour: Armourer's Scrap; martial weapons: Blacksmith's Whetstone; wands, staves and sceptres: Arcanist's
   * Etcher). Selling to a vendor (disenchanting): 1 shard by rarity. Amounts are in whole orbs (10 shards make one).
   * Returns { bench: [{ id, amount }], vendor: [{ id, amount }] }.
   */
  function salvageParts(item) {
    var bench = [], vendor = [];
    if (!item) return { bench: bench, vendor: vendor };
    if (item.sockets > 0) bench.push({ id: ARTIFICER, amount: item.sockets / 10 });
    var q = Math.floor((item.quality || 0) / 5);
    var cls = item.itemClass;
    var qId = ARMOUR_CLASSES.indexOf(cls) >= 0 ? ARMOUR_Q : CASTER_CLASSES.indexOf(cls) >= 0 ? CASTER_Q :
      MARTIAL_CLASSES.indexOf(cls) >= 0 ? WEAPON_Q : null;
    if (q > 0 && qId) bench.push({ id: qId, amount: q });
    var r = norm(item.rarity);
    if (r === 'magic') vendor.push({ id: C_ + 'CurrencyUpgradeToMagic', amount: 0.1 });
    if (r === 'rare') vendor.push({ id: C_ + 'CurrencyUpgradeMagicToRare', amount: 0.1 });
    return { bench: bench, vendor: vendor };
  }

  return {
    CHECK_POINTS: CHECK_POINTS, MAYBE_POINTS: MAYBE_POINTS, MUST_BONUS: MUST_BONUS, PHASE_LABEL: PHASE_LABEL,
    statLine: statLine, parseItem: parseItem, weaponDps: weaponDps, rollQuality: rollQuality, checkItem: checkItem,
    searchLines: searchLines, salvageParts: salvageParts, defenceText: defenceText
  };
});
