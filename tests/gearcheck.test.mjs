// Gear check: reading Copied items, tiers from the game's tier lists, and Verdicts against Build needs.
// The Build needs here are made up for the tests (the real ones stay on the PC that made them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const GC = require('../src/gearcheck.js');
const TIERS = JSON.parse(readFileSync(new URL('../data/gear-tiers.json', import.meta.url), 'utf8'));

// Two items copied with Ctrl+Alt+C in patch 1.0.0c.
const RING = `Item Class: Rings
Rarity: Rare
Gale Grasp
Gold Ring
--------
Requires: Level 56
--------
Item Level: 78
--------
{ Implicit Modifier }
8(6-15)% increased Rarity of Items found
--------
{ Prefix Modifier "Magpie's" (Tier: 3) }
8(8-11)% increased Rarity of Items found
{ Prefix Modifier "Cauterising" (Tier: 3) — Damage, Elemental, Fire }
27(23-28)% increased Fire Damage
{ Prefix Modifier "Gleaming" (Tier: 5) — Damage, Physical, Attack }
Adds 7(5-7) to 11(9-13) Physical Damage to Attacks
{ Suffix Modifier "of the Lightning" (Tier: 2) — Elemental, Lightning, Resistance }
+38(36-40)% to Lightning Resistance
{ Suffix Modifier "of the Fox" (Tier: 6) — Attribute }
+15(13-16) to Dexterity
{ Crafted Suffix Modifier "of the Polar Bear" (Tier: 3) — Elemental, Cold, Resistance }
+34(31-35)% to Cold Resistance
`;
const TRAP = `Item Class: Traps
Rarity: Rare
Armageddon Device
Hook Trap
--------
Quality: +20% (augmented)
Physical Damage: 253-465 (augmented)
Critical Hit Chance: 10.00%
Attacks per Second: 1.70
--------
Requires: Level 76, 56 (augmented) Dex, 56 (augmented) Int
--------
Sockets: S S
--------
Item Level: 81
--------
36% increased Physical Damage (rune)
--------
{ Implicit Modifier }
Snares targets Hit
--------
Grants Skill: Shrapnel Trap
--------
{ Prefix Modifier "Tempered" (Tier: 2) — Damage, Physical, Attack }
Adds 29(27-41) to 60(46-69) Physical Damage
{ Prefix Modifier "Tyrannical" (Tier: 2) — Damage, Physical, Attack }
169(155-169)% increased Physical Damage
{ Prefix Modifier "Steady" (Tier: 5) — Attack }
+209(168-236) to Accuracy Rating
{ Suffix Modifier "of the Drought" (Tier: 2) — Mana, Physical, Attack }
Leeches 7.02(7-7.9)% of Physical Damage as Mana
{ Suffix Modifier "of the Proficient" (Tier: 1) }
35% reduced Attribute Requirements
{ Suffix Modifier "of Rage" (Tier: 4) — Damage, Attack, Critical }
+14(14-16)% to Critical Damage Bonus
`;
// The ring as plain Ctrl+C would copy it: no headings, no tiers.
const RING_PLAIN = `Item Class: Rings
Rarity: Rare
Gale Grasp
Gold Ring
--------
Requires: Level 56
--------
Item Level: 78
--------
8% increased Rarity of Items found (implicit)
--------
27% increased Fire Damage
Adds 7 to 11 Physical Damage to Attacks
+38% to Lightning Resistance
+15 to Dexterity
+34% to Cold Resistance (crafted)
`;
function boots(lines, { ev = 120, es = 0, base = 'Rawhide Boots' } = {}) {
  return ['Item Class: Boots', 'Rarity: Rare', 'Doom Track', base, '--------',
    ev ? 'Evasion Rating: ' + ev : '', es ? 'Energy Shield: ' + es : '', '--------', 'Item Level: 80', '--------',
    ...lines].filter(s => s !== '').join('\n');
}
const ELE = ['+#% to fire resistance', '+#% to cold resistance', '+#% to lightning resistance', '+#% to all elemental resistances'];
const NEEDS = {
  builds: [{ id: 'a', name: 'Runner', rank: 1 }, { id: 'b', name: 'Caster', rank: 2 }, { id: 'c', name: 'Pathfinder', rank: 3 }],
  classes: {
    Boots: [
      { build: 0, stage: 'Endgame', phase: 'endgame', isRareUseful: true, defence: { any: ['ev'] },
        must: [['#% increased movement speed']], wanted: [['#% increased movement speed'], ['+# to maximum life'], ELE],
        min: [{ keys: ['#% increased movement speed'], value: 20 }] },
      { build: 1, stage: 'Endgame', phase: 'endgame', isRareUseful: true, defence: { any: ['es'] },
        must: [], wanted: [['+# to maximum energy shield'], ELE] },
      { build: 2, stage: 'Endgame', phase: 'endgame', isRareUseful: false, unique: 'Bones of Ullr' }
    ],
    Rings: [
      { build: 0, stage: 'Endgame', phase: 'endgame', isRareUseful: true, must: [], wanted: [['+# to maximum life'], ELE] },
      { build: 1, stage: 'Endgame', phase: 'endgame', isRareUseful: true, must: [], wanted: [['#% increased rarity of items found']],
        avoid: [['+# to dexterity']] }
    ]
  }
};

test('reads a Ctrl+Alt+C copy: names, tiers, kinds and rolls', () => {
  const it = GC.parseItem(RING);
  assert.equal(it.itemClass, 'Rings');
  assert.equal(it.rarity, 'Rare');
  assert.equal(it.name, 'Gale Grasp');
  assert.equal(it.base, 'Gold Ring');
  assert.equal(it.itemLevel, 78);
  assert.equal(it.requiredLevel, 56);
  assert.equal(it.isAdvanced, true);
  assert.deepEqual(it.modifiers.map(m => m.kind), ['implicit', 'prefix', 'prefix', 'prefix', 'suffix', 'suffix', 'suffix']);
  assert.deepEqual(it.modifiers.map(m => m.tier), [0, 3, 3, 5, 2, 6, 3]);
  const cold = it.modifiers[6];
  assert.equal(cold.source, 'crafted');
  assert.equal(cold.name, 'of the Polar Bear');
  assert.deepEqual(cold.tags, ['Elemental', 'Cold', 'Resistance']);
  assert.deepEqual(cold.lines[0], { text: '+34% to Cold Resistance', stat: '+#% to Cold Resistance', key: '+#% to cold resistance', values: [34] });
  assert.deepEqual(it.modifiers[3].lines[0].values, [7, 11]);
});

test('reads weapon numbers, sockets, quality, runes and skills', () => {
  const it = GC.parseItem(TRAP);
  assert.equal(it.quality, 20);
  assert.equal(it.sockets, 2);
  assert.deepEqual(it.weapon.physical, [253, 465]);
  assert.equal(it.weapon.aps, 1.7);
  assert.equal(it.weapon.crit, 10);
  assert.equal(it.grantsSkill, 'Shrapnel Trap');
  assert.deepEqual(it.modifiers.map(m => m.kind), ['rune', 'implicit', 'prefix', 'prefix', 'prefix', 'suffix', 'suffix', 'suffix']);
  assert.equal(it.modifiers[5].lines[0].stat, 'Leeches #% of Physical Damage as Mana');
  assert.deepEqual(it.modifiers[5].lines[0].values, [7.02]);
  assert.equal(it.modifiers[6].lines[0].stat, '#% reduced Attribute Requirements');
  assert.ok(Math.abs(GC.weaponDps(it).physical - 610.3) < 0.1);
  assert.equal(GC.parseItem('Some other text'), null);
});

test('the game tier lists give the same tiers the game shows, and how many there are', () => {
  for (const [text, want] of [[RING, [[3, 3], [3, 6], [5, 9], [2, 8], [6, 8], [3, 8]]], [TRAP, [[2, 9], [2, 8], [5, 10], [2, 4], [1, 5], [4, 6]]]]) {
    const it = GC.parseItem(text);
    const got = it.modifiers.filter(m => m.kind === 'prefix' || m.kind === 'suffix').map(m => {
      const saved = m.tier;
      m.tier = 0;                                  // find it from the roll alone, as for a plain Ctrl+C copy
      const r = GC.rollQuality(m, it, TIERS);
      m.tier = saved;
      return [r.tier, r.of];
    });
    assert.deepEqual(got, want);
  }
});

test('a plain Ctrl+C copy still gets tiers from its rolls', () => {
  const it = GC.parseItem(RING_PLAIN);
  assert.equal(it.isAdvanced, false);
  assert.deepEqual(it.modifiers.map(m => m.kind), ['implicit', 'explicit', 'explicit', 'explicit', 'explicit', 'explicit']);
  assert.equal(it.modifiers[5].source, 'crafted');
  const r = GC.checkItem(it, NEEDS, TIERS);
  const tier = (stat) => r.lines.find(l => l.stat === stat).tier;
  assert.equal(tier('+#% to Lightning Resistance'), 2);
  assert.equal(tier('+# to Dexterity'), 6);
  assert.equal(tier('Adds # to # Physical Damage to Attacks'), 5);
});

test('resistances each count, and the best build decides', () => {
  const r = GC.checkItem(GC.parseItem(RING), NEEDS, TIERS);
  assert.equal(r.verdict, 'maybe');                 // two good resistances: 1 + 1 = 2 points, under 2.6
  assert.equal(r.fits[0].buildName, 'Runner');
  assert.deepEqual(r.fits[0].hits.map(h => h.text), ['+38% to Lightning Resistance', '+34% to Cold Resistance']);
  assert.equal(r.fits[0].points, 2);
  // Build "Caster" avoids Dexterity, so the rarity on this ring doesn't make it a fit.
  assert.ok(!r.fits.some(f => f.buildName === 'Caster'));
  assert.deepEqual(GC.searchLines(r).map(l => l.text), ['+38% to Lightning Resistance', '+34% to Cold Resistance']);
});

test('implicits and runes add no points', () => {
  const ring = RING.replace(/\{ Prefix Modifier "Magpie's"[\s\S]*$/, '');      // only the implicit rarity is left
  const r = GC.checkItem(GC.parseItem(ring), NEEDS, TIERS);
  assert.equal(r.verdict, 'junk');
  assert.equal(r.fits.length, 0);
});

test('must-haves, minimum rolls and base defences decide which builds fit', () => {
  const good = boots(['{ Prefix Modifier "Runner\'s" (Tier: 2) }', '30(30-34)% increased Movement Speed',
    '{ Prefix Modifier "Vigorous" (Tier: 2) }', '+120(110-124) to maximum Life',
    '{ Suffix Modifier "of the Kraken" (Tier: 2) }', '+37(36-40)% to Cold Resistance']);
  let r = GC.checkItem(GC.parseItem(good), NEEDS, TIERS);
  assert.equal(r.verdict, 'check');
  assert.equal(r.fits[0].buildName, 'Runner');
  assert.equal(r.fits[0].points, 3.5);              // three top rolls, plus 0.5 for meeting the must-have
  // An energy shield base: the evasion build can't use it.
  r = GC.checkItem(GC.parseItem(good.replace('Evasion Rating: 120', 'Energy Shield: 40').replace('Rawhide Boots', 'Silk Slippers')), NEEDS, TIERS);
  assert.ok(!r.fits.some(f => f.buildName === 'Runner'));
  // No movement speed: fails the must-have.
  r = GC.checkItem(GC.parseItem(good.replace('30(30-34)% increased Movement Speed', '+12(10-14) to Dexterity')), NEEDS, TIERS);
  assert.ok(!r.fits.some(f => f.buildName === 'Runner'));
  // 15% movement speed: under the guide's minimum of 20.
  r = GC.checkItem(GC.parseItem(good.replace('30(30-34)%', '15(15-19)%')), NEEDS, TIERS);
  assert.ok(!r.fits.some(f => f.buildName === 'Runner'));
  assert.deepEqual(r.uniqueInstead, ['Bones of Ullr']);
});

test('low rolls make junk, middling ones maybe', () => {
  const low = boots(['{ Prefix Modifier "Brisk" (Tier: 6) }', '10(10-14)% increased Movement Speed',
    '{ Suffix Modifier "of the Whelpling" (Tier: 8) }', '+11(10-15)% to Fire Resistance']);
  assert.equal(GC.checkItem(GC.parseItem(low), NEEDS, TIERS).verdict, 'junk');
  const mid = boots(['{ Prefix Modifier "Fleet" (Tier: 4) }', '20(20-24)% increased Movement Speed',
    '{ Prefix Modifier "Hale" (Tier: 6) }', '+60(55-69) to maximum Life',
    '{ Suffix Modifier "of the Squall" (Tier: 4) }', '+28(26-30)% to Lightning Resistance']);
  assert.equal(GC.checkItem(GC.parseItem(mid), NEEDS, TIERS).verdict, 'maybe');
});

test('uniques, unidentified items and unknown classes are not judged as sellable', () => {
  assert.equal(GC.checkItem(GC.parseItem(RING.replace('Rarity: Rare', 'Rarity: Unique')), NEEDS, TIERS).verdict, 'unique');
  assert.equal(GC.checkItem(GC.parseItem(RING + '--------\nUnidentified\n'), NEEDS, TIERS).verdict, 'unidentified');
  const r = GC.checkItem(GC.parseItem(TRAP), NEEDS, TIERS);
  assert.equal(r.verdict, 'junk');
  assert.match(r.reason, /None of the builds uses traps/);
});

test('magic items find their base inside the name', () => {
  const magic = 'Item Class: Rings\nRarity: Magic\nGlowing Gold Ring of the Fox\n--------\nItem Level: 40\n--------\n' +
    '{ Suffix Modifier "of the Fox" (Tier: 6) }\n+15(13-16) to Dexterity\n';
  const r = GC.checkItem(GC.parseItem(magic), NEEDS, TIERS);
  assert.equal(r.item.base, 'Gold Ring');
});

test('what junk gives when destroyed', () => {
  const s = GC.salvageParts(GC.parseItem(TRAP));
  assert.deepEqual(s.bench, [{ id: 'Metadata/Items/Currency/CurrencyAddEquipmentSocket', amount: 0.2 },
                             { id: 'Metadata/Items/Currency/CurrencyWeaponQuality', amount: 4 }]);
  assert.deepEqual(s.vendor, [{ id: 'Metadata/Items/Currency/CurrencyUpgradeMagicToRare', amount: 0.1 }]);
  assert.deepEqual(GC.salvageParts(GC.parseItem(RING)).bench, []);
});
