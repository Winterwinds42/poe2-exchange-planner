/* POE2 Exchange Planner: the Gear check page. Shows the Copied list from tools/gear_check.py with a Verdict
 * for each item (src/gearcheck.js), newest first. Runs only from that local server (http://127.0.0.1:<port>/).
 */
(function () {
  'use strict';
  var GC = window.PoeGearCheck, MK = window.PoeExchangeMarket;
  var STORE = 'poe2-exchange-planner/gear-check/v1';
  var VERDICT_LABEL = { check: 'Price check it', maybe: 'Maybe', junk: 'Junk', unique: 'Unique: check it yourself',
                        unidentified: 'Unidentified', other: 'Not gear' };
  var FILTERS = [['all', 'All'], ['check', 'Price check it'], ['maybe', 'Maybe'], ['junk', 'Junk'], ['rest', 'Not judged']];
  var SHARD = { "Artificer's Orb": "Artificer's Shard", 'Regal Orb': 'Regal Shard', 'Orb of Transmutation': 'Transmutation Shard' };

  var state = Object.assign({ filter: 'all', league: '' }, load());
  var needs = null, tiers = null, names = {}, values = {}, version = -1, items = [], results = {};

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ } }
  function getJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      return r.ok ? r.json() : r.json().then(function (j) { throw new Error(j.error || r.status); });
    });
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gear-Check': '1' },
                        body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
  }
  function fmt(n) {
    if (!(n > 0)) return '0';
    return n >= 10 ? String(Math.round(n)) : n >= 1 ? n.toFixed(1).replace(/\.0$/, '') : n.toPrecision(2);
  }

  /* ---- values of what junk salvages into ---- */
  function leagues() { return MK.leagues(window.POE2_PRICES); }
  function pickLeague() {
    var ls = leagues();
    if (state.league && ls.indexOf(state.league) >= 0) return state.league;
    return ls.filter(function (l) { return !/^(HC|Hardcore)\b|SSF|Solo|Standard|Early Access/i.test(l); })[0] || ls[0] || '';
  }
  function renderLeagues() {
    var ls = leagues(), cur = pickLeague();
    $('gcLeague').innerHTML = ls.map(function (l) {
      return '<option' + (l === cur ? ' selected' : '') + '>' + esc(l) + '</option>';
    }).join('');
    $('gcLeague').parentNode.hidden = !ls.length;
    values = cur ? MK.build(window.POE2_PRICES, cur, {}).values || {} : {};
  }

  /** "2 Artificer's Shards and 4 Blacksmith's Whetstone, worth about 6.8 Exalted" */
  function partsText(parts) {
    var total = 0, isPriced = true;
    var words = parts.map(function (p) {
      var name = names[p.id] || p.id.split('/').pop();
      var v = values[p.id];
      if (v > 0) total += v * p.amount; else isPriced = false;
      if (p.amount < 1 && SHARD[name]) {
        var n = Math.round(p.amount * 10);
        return n + ' ' + SHARD[name] + (n === 1 ? '' : 's');
      }
      return fmt(p.amount) + ' ' + name;
    });
    if (!words.length) return '';
    return words.join(' and ') + (total > 0 ? ', worth about ' + fmt(total) + ' Exalted' + (isPriced ? '' : ' plus parts with no price') : '');
  }
  function salvageHtml(item) {
    var s = GC.salvageParts(item);
    var out = [];
    if (s.bench.length) out.push('Salvage Bench: ' + esc(partsText(s.bench)) + '.');
    if (s.vendor.length) out.push((s.bench.length ? 'Or sell it to a vendor: ' : 'Sell it to a vendor: ') + esc(partsText(s.vendor)) + '.');
    return out.length ? '<p class="gc-salvage">' + out.join(' ') + '</p>' : '';
  }

  /* ---- one item ---- */
  function tierText(l) {
    if (!l.tier) return l.kind === 'implicit' ? 'implicit' : l.kind === 'rune' ? 'rune' : l.kind === 'enchant' ? 'enchant' : '';
    return 'tier ' + l.tier + (l.of ? ' of ' + l.of : '');
  }
  function bestText(l) {
    if (!l.best) return '';
    var r = l.best.slice(1).map(function (x) { return x[0] === x[1] ? fmt(x[0]) : fmt(x[0]) + '–' + fmt(x[1]); });
    return r.length ? 'best ' + r.join(' to ') : '';
  }
  function lineHtml(l) {
    var t = tierText(l);
    return '<span class="gc-line' + (l.quality >= 1 ? ' q1' : '') + '">' + esc(l.text) +
      (t ? ' <span class="gc-tier">' + esc(t) + '</span>' : '') + '</span>';
  }
  function fitsHtml(r) {
    var seen = {}, rows = [];
    r.fits.forEach(function (f) {
      if (seen[f.build] || rows.length >= 4) return;
      seen[f.build] = true;
      var phase = GC.PHASE_LABEL[f.phase] || f.phase, stage = f.stage.trim();
      var plain = /^(endgame|maps|early maps|campaign|levell?ing)$/i.test(stage);
      rows.push('<li>' + esc(f.buildName) + ' <span class="muted">(' + esc(phase + (plain ? '' : ', “' + stage + '” gear')) + ')</span>: ' +
        esc(f.hits.map(function (h) { return h.text; }).join('; ')) +
        ' <span class="muted num">' + f.points.toFixed(1) + ' points</span></li>');
    });
    return rows.length ? '<ul class="gc-fits">' + rows.join('') + '</ul>' : '';
  }
  function detailHtml(r) {
    if (!r.lines.length) return '';
    var n = needs ? needs.builds.length : 0;
    var rows = r.lines.map(function (l) {
      return '<tr><td>' + esc(l.text) + '</td><td>' + esc([l.kind === 'explicit' ? '' : l.kind, l.source].filter(Boolean).join(', ')) +
        (l.name ? ' <span class="muted">' + esc(l.name) + '</span>' : '') + '</td><td class="num">' + esc(l.tier ? tierText(l) : '') +
        '</td><td class="num">' + esc(bestText(l)) + '</td><td class="num">' + (n ? l.wantedBy + ' of ' + n : '') + '</td></tr>';
    }).join('');
    return '<details class="gc-more"><summary>All lines, and how many builds want each</summary><table><thead><tr><th>Line</th>' +
      '<th>Kind</th><th>Tier</th><th>Best roll</th><th>Builds wanting it here</th></tr></thead><tbody>' + rows + '</tbody></table></details>';
  }
  function itemHtml(entry, number) {
    var r = results[entry.id];
    var it = r.item || {};
    var title = it.name && it.base && it.name !== it.base ? it.name : '';
    var sub = [it.base || it.name, it.itemClass, it.itemLevel ? 'item level ' + it.itemLevel : ''].filter(Boolean).join(' · ');
    var dps = r.dps && r.dps.physical + r.dps.elemental > 0 ?
      ' · <span class="num">' + fmt(r.dps.physical) + '</span> physical' + (r.dps.elemental > 0 ? ' + <span class="num">' + fmt(r.dps.elemental) + '</span> elemental' : '') + ' damage per second' : '';
    var html = '<li class="gc-item v-' + r.verdict + '"><div class="gc-head"><span class="gc-badge">' + esc(VERDICT_LABEL[r.verdict]) + '</span>' +
      (title ? '<span class="gc-name">' + esc(title) + '</span>' : '') + '<span class="muted">' + esc(sub) + dps + '</span>' +
      '<span class="gc-end"><span class="muted num">#' + number + '</span>' +
      (it.name ? '<button type="button" class="link" data-copy="' + esc(it.name) + '" title="Paste it into the stash search to find the item">Copy name</button>' : '') +
      '<button type="button" class="link" data-remove="' + esc(entry.id) + '">Remove</button></span></div>';
    html += '<p class="gc-why">' + esc(r.reason) +
      (r.uniqueInstead && r.uniqueInstead.length && r.verdict === 'junk' ? ' Some builds use a unique here instead: ' + esc(r.uniqueInstead.slice(0, 3).join(', ')) + '.' : '') + '</p>';
    if (r.verdict === 'check' || r.verdict === 'maybe') {
      var lines = GC.searchLines(r);
      if (lines.length) html += '<div class="gc-search"><span class="muted">Tick in the overlay:</span>' + lines.map(lineHtml).join('') + '</div>';
      html += fitsHtml(r);
    }
    if (r.verdict === 'junk') html += salvageHtml(it);
    html += detailHtml(r);
    return html + '</li>';
  }

  /* ---- the list ---- */
  function judge() {
    items.forEach(function (entry) {
      if (results[entry.id]) return;
      var it = GC.parseItem(entry.text);
      results[entry.id] = needs ? GC.checkItem(it, needs, tiers) :
        { verdict: 'other', item: it || {}, lines: [], fits: [], reason: 'No Build needs loaded, so items are not judged yet.' };
    });
  }
  function group(v) { return v === 'check' || v === 'maybe' || v === 'junk' ? v : 'rest'; }
  function renderList() {
    judge();
    var counts = { all: items.length, check: 0, maybe: 0, junk: 0, rest: 0 };
    items.forEach(function (e) { counts[group(results[e.id].verdict)]++; });
    $('gcFilter').innerHTML = FILTERS.map(function (f) {
      return '<button type="button" class="tp" data-filter="' + f[0] + '" aria-pressed="' + (state.filter === f[0]) + '">' + esc(f[1]) +
        ' <span class="tp-n">' + counts[f[0]] + '</span></button>';
    }).join('');
    var shown = [];
    for (var k = items.length - 1; k >= 0; k--) {
      var e = items[k];
      if (state.filter === 'all' || group(results[e.id].verdict) === state.filter) shown.push(itemHtml(e, k + 1));
    }
    $('gcList').innerHTML = shown.join('') || '<li class="gc-empty">' + (items.length ? 'Nothing here with this filter.' :
      'No items yet. In the game, hover an item and press Ctrl+Alt+C.') + '</li>';
  }

  function poll() {
    getJson('/api/items').then(function (j) {
      var chip = $('gcWatch');
      chip.className = 'chip ' + (j.isWatching ? 'ok' : 'old');
      chip.textContent = j.isWatching ? 'Watching the clipboard' : 'Not watching the clipboard: paste items below';
      if (j.version !== version) {
        version = j.version;
        items = j.items || [];
        var keep = {};
        items.forEach(function (e) { if (results[e.id]) keep[e.id] = results[e.id]; });
        results = keep;
        renderList();
      }
    }).catch(function () {
      var chip = $('gcWatch');
      chip.className = 'chip none';
      chip.textContent = 'Not running: start "Gear check.cmd" again';
    }).then(function () { setTimeout(poll, 1500); });
  }

  function start() {
    $('gcCheckPts').textContent = GC.CHECK_POINTS;
    $('gcMaybePts').textContent = GC.MAYBE_POINTS;
    renderLeagues();
    Promise.all([
      getJson('/api/needs').catch(function (e) { return { error: e.message }; }),
      getJson('/data/gear-tiers.json'),
      getJson('/data/currencies.json')
    ]).then(function (res) {
      if (res[0] && !res[0].error) needs = res[0];
      tiers = res[1];
      (res[2].currencies || []).forEach(function (c) { names[c.id] = c.name; });
      if (!needs) {
        $('gcNote').hidden = false;
        $('gcNote').innerHTML = '<h2>No Build needs yet</h2><p>Items are listed but not judged. Run <code>python -I tools/make_gear_needs.py ' +
          '&lt;research folder&gt;</code>, then reload this page.</p>';
      } else {
        $('gcSource').textContent = 'From ' + needs.source + ', made ' + needs.made + '. Tiers from the game files' +
          (tiers.patch ? ' (' + tiers.patch + ')' : '') + '.';
        $('gcBuilds').textContent = needs.builds.slice().sort(function (a, b) { return a.rank - b.rank; })
          .map(function (b) { return b.name; }).join(' · ');
      }
      poll();
    }).catch(function (e) {
      $('gcNote').hidden = false;
      $('gcNote').innerHTML = '<h2>Could not load the page data</h2><p>' + esc(e.message) + '</p>';
    });

    $('gcFilter').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-filter]');
      if (!b) return;
      state.filter = b.getAttribute('data-filter');
      save();
      renderList();
    });
    $('gcList').addEventListener('click', function (ev) {
      var rm = ev.target.closest('[data-remove]');
      if (rm) { post('/api/items/remove', { id: rm.getAttribute('data-remove') }); return; }
      var cp = ev.target.closest('[data-copy]');
      if (cp && navigator.clipboard) {
        // The watcher ignores this: a name alone doesn't start with "Item Class:".
        navigator.clipboard.writeText(cp.getAttribute('data-copy')).then(function () {
          cp.textContent = 'Copied';
          setTimeout(function () { cp.textContent = 'Copy name'; }, 1500);
        });
      }
    });
    $('gcClear').addEventListener('click', function () {
      if (items.length && confirm('Remove all ' + items.length + ' items from the list?')) post('/api/items/clear');
    });
    $('gcPasteAdd').addEventListener('click', function () {
      post('/api/items/add', { text: $('gcPasteText').value }).then(function (j) {
        $('gcPasteMsg').textContent = j.added ? 'Added ' + j.added + '.' : 'Nothing new to add (each item must start with "Item Class:").';
        if (j.added) $('gcPasteText').value = '';
      });
    });
    $('gcLeague').addEventListener('change', function (e) {
      state.league = e.target.value;
      save();
      renderLeagues();
      renderList();
    });
  }

  start();
})();
