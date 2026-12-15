/* SCDOORCORE: the door screen's rules (step 24), pure, so test/door-core.test.js runs them in Node. No DOM, no calls to
   the server; the queue is given its storage. A classic script, loaded with the door screen (portal-door.js).

   find(regs, text)       the sign-ups the find box means, as it is typed: a whole pass code (with or without its dashes,
                          any case), its last four characters, or any person's name (capitals and accents ignored).
                          Each answer is { reg, by: 'code' | 'last4' | 'name' }: codes first, then names that start with
                          what was typed (any word of them), then names that hold it.
   passOf(text)           the pass code in what a camera or the box read, when it is one of this site's
                          (SC-XXXX-XXXX-XXXX from 23456789AFHKMRWXY), else null.
   queue(storage, key)    check-ins waiting for a signal: ids only, never a name or an address. Kept in localStorage,
                          so they outlast a reload; every read and write is in try/catch (private mode, a full store).
   readPaste(text, unit, rules)   a pasted list of results: one per line, "name, value" or name<TAB>value. */
(function (root) {
  'use strict';

  var ALPHABET = '23456789AFHKMRWXY';
  var PASS = new RegExp('^SC-[' + ALPHABET + ']{4}-[' + ALPHABET + ']{4}-[' + ALPHABET + ']{4}$');

  // "sc-7k4m xr9w-h3ay" -> "SC7K4MXR9WH3AY"
  function normCode(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^0-9A-Z]/g, ''); }
  // Lower case, accents taken away, white space folded: "  José " -> "jose".
  function fold(s) {
    var t = String(s == null ? '' : s).toLowerCase();
    if (t.normalize) t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return t.replace(/\s+/g, ' ').trim();
  }

  function passOf(text) {
    var c = normCode(text);
    if (c.length !== 14 || c.slice(0, 2) !== 'SC') return null;
    var code = 'SC-' + c.slice(2, 6) + '-' + c.slice(6, 10) + '-' + c.slice(10, 14);
    return PASS.test(code) ? code : null;
  }

  // What was typed, read as a code: the whole code (14 characters with SC, or the 12 after it), or the last four.
  function codeQuery(text) {
    var t = String(text == null ? '' : text).trim();
    if (!/^[\sA-Za-z0-9-]+$/.test(t)) return null;
    var c = normCode(t), ours = function (x) { return x.split('').every(function (ch) { return ALPHABET.indexOf(ch) >= 0; }); };
    if (c.length === 14 && c.slice(0, 2) === 'SC' && ours(c.slice(2))) return { whole: c };
    if (c.length === 12 && ours(c)) return { whole: 'SC' + c };
    if (c.length === 4 && ours(c)) return { last4: c };
    return null;
  }

  function find(regs, text) {
    var list = regs || [], q = fold(text);
    if (!q) return [];
    var out = [], seen = {};
    function add(reg, by) { if (!seen[reg.id]) { seen[reg.id] = true; out.push({ reg: reg, by: by }); } }
    var cq = codeQuery(text);
    if (cq) {
      list.forEach(function (r) {
        var code = normCode(r.pass_code);
        if (cq.whole && code === cq.whole) add(r, 'code');
        else if (cq.last4 && code.slice(-4) === cq.last4) add(r, 'last4');
      });
    }
    var starts = [], holds = [];
    list.forEach(function (r) {
      if (seen[r.id]) return;
      var names = (r.people || []).map(function (p) { return fold(p.name); });
      if (names.some(function (n) { return n.indexOf(q) === 0 || n.indexOf(' ' + q) >= 0; })) starts.push(r);
      else if (names.some(function (n) { return n.indexOf(q) >= 0; })) holds.push(r);
    });
    starts.concat(holds).forEach(function (r) { add(r, 'name'); });
    return out;
  }

  // The three numbers at the top: people checked in, people still to come, and people who walked up.
  function counts(regs) {
    var c = { in: 0, to_come: 0, walk_ups: 0 };
    (regs || []).forEach(function (r) {
      (r.people || []).forEach(function (p) {
        if (p.checked_in_at) c.in++; else c.to_come++;
        if (r.walk_up) c.walk_ups++;
      });
    });
    return c;
  }

  // ---------------------------------------------------------------- the queue
  // Each item: { k, s, r, e }: a key of its own, the event's slug, the sign-up's id and the people's ids (null for
  // everyone on it). Nothing else is kept. A check-in of the same people on the same sign-up is kept once.
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function cleanItem(x) {
    if (!x || typeof x !== 'object' || typeof x.k !== 'string' || !UUID.test(String(x.r))) return null;
    if (typeof x.s !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(x.s)) return null;
    var e = null;
    if (x.e != null) {
      if (!Array.isArray(x.e) || !x.e.length || x.e.length > 8 || !x.e.every(function (id) { return UUID.test(String(id)); })) return null;
      e = x.e.map(String);
    }
    return { k: x.k.slice(0, 64), s: x.s, r: String(x.r), e: e };
  }
  function same(a, b) {
    return a.s === b.s && a.r === b.r && (a.e === null ? b.e === null : b.e !== null && a.e.slice().sort().join() === b.e.slice().sort().join());
  }

  function queue(storage, key) {
    var name = key || 'sc-door-queue';
    // What this page holds. The store is read before each change, so another tab's items are kept; when the store
    // cannot be read or written (private mode, full), the page goes on with what it holds.
    var memory = [], usable = true;
    function load() {
      if (!usable || !storage) return memory.slice();
      try {
        var raw = storage.getItem(name), list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.map(cleanItem).filter(Boolean) : [];
      } catch (x) { usable = false; return memory.slice(); }
    }
    function save(list) {
      memory = list;
      if (!usable || !storage) return;
      try {
        if (list.length) storage.setItem(name, JSON.stringify(list)); else storage.removeItem(name);
      } catch (x) { usable = false; }
    }
    memory = load();
    return {
      list: function (slug) { memory = load(); return memory.filter(function (x) { return !slug || x.s === slug; }); },
      count: function (slug) { return this.list(slug).length; },
      // Adds a check-in to send later; answers the item kept (the one already there, if it is the same check-in).
      add: function (item) {
        var it = cleanItem(item);
        if (!it) return null;
        var list = load();
        for (var i = 0; i < list.length; i++) if (same(list[i], it)) return list[i];
        list.push(it);
        save(list);
        return it;
      },
      // The server confirmed it (or refused it for good): it goes.
      drop: function (k) { save(load().filter(function (x) { return x.k !== k; })); },
      clear: function () { save([]); }
    };
  }

  // ---------------------------------------------------------------- a pasted list of results
  // One line each: "Ana Ruiz, 1:18", "Ana Ruiz<TAB>1:18" or "1:18" (no name: unclaimed). The value is what comes after
  // the last tab, or else the last comma, so a name may hold a comma ("Ruiz, Ana, 1:18"). Blank lines are left out.
  // rules: SCRULES (parseValue(unit, text), readResultName(name)). Each row: { line, name, value, text, nameText,
  // valueText, error }: name and value as read (null when they could not be), the line and its two parts as pasted,
  // and error, the first problem on that line in words, or null.
  function readPaste(text, unit, rules) {
    var rows = [];
    String(text == null ? '' : text).split(/\r\n|\r|\n/).forEach(function (raw, i) {
      if (!raw.trim()) return;
      var cut = raw.lastIndexOf('\t');
      if (cut < 0) cut = raw.lastIndexOf(',');
      var nameText = cut < 0 ? '' : raw.slice(0, cut);
      var valueText = (cut < 0 ? raw : raw.slice(cut + 1)).trim();
      var row = { line: i + 1, name: null, value: null, text: raw, nameText: nameText.trim(), valueText: valueText, error: null };
      var n = rules.readResultName(nameText);
      if (!n.ok) row.error = n.message;
      else row.name = n.value;
      var v = rules.parseValue(unit, valueText);
      if (!v.ok) row.error = row.error || (cut < 0 && /[a-z]/i.test(valueText) ? 'Put a comma between the name and the ' + (unit === 'time' ? 'time.' : 'reps.') : v.message);
      else row.value = v.value;
      rows.push(row);
    });
    return rows;
  }

  root.SCDOORCORE = { ALPHABET: ALPHABET, normCode: normCode, fold: fold, passOf: passOf, codeQuery: codeQuery, find: find,
    counts: counts, queue: queue, readPaste: readPaste };
})(typeof window !== 'undefined' ? window : globalThis);
