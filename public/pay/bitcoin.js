/* A Bitcoin invoice on the pay page (step 51): the sky with the sun going down as the price runs out, the amount, the code
   on two networks, the stages, and what the receipt says. A classic script, loaded before pay.js, and only while paying in
   bitcoin is on or for the sample (lib/site/render.js). It asks nothing itself: pay.js gives it the state and the two
   questions (ask, start), and the sample (sample.js) answers them with made-up numbers.

   The state is the server's (lib/pay/bitcoin.js stateOf): { number, status, amount_cents, amount_sats, missing_sats,
   missing_cents, network, hold_s, left_s, at, codes: { lightning, onchain }: { text, link, svg } }. The time left is counted
   from the answer, never from the phone's own idea of the hour. Nothing of it is kept in the browser.

   It asks every 3 seconds while the page is on the screen, every 10 after two minutes, and not at all while it is hidden.
   window.SCBTCPAY has the pure parts for the tests. The words are the site document's, in a bundle of their own. */
(function () {
  'use strict';
  var T = function (k, v) { return window.SCSITE.t(k, v); };
  var B = window.SCBTC;
  // Each network's words: its name, when to choose it, and what a screen reader calls its code.
  var NET = {
    lightning: { name: 'pay.btc.lightning', line: 'pay.btc.lightning.line', code: 'pay.btc.lightning.code' },
    onchain: { name: 'pay.btc.onchain', line: 'pay.btc.onchain.line', code: 'pay.btc.onchain.code' }
  };
  var STAGES = ['pay.btc.stage.waiting', 'pay.btc.stage.seen', 'pay.btc.stage.paid'];
  var OVER = ['paid', 'flagged', 'refunded'];
  var now = null; // the invoice on the screen

  // ---------------------------------------------------------------- pure parts

  function units(cents, sats) {
    return [T('pay.btc.sats', { n: B.grouped(sats) }), T('pay.btc.btc', { n: B.btc(sats) }), T('pay.btc.rate', { rate: B.dollars(B.rateOf(cents, sats) * 100) })];
  }
  function both(cents, sats) { return B.dollars(cents) + ' (' + T('pay.btc.sats', { n: B.grouped(sats) }) + ')'; }
  function shortLine(s) { return T('pay.btc.short', { came: both(s.amount_cents - s.missing_cents, s.amount_sats - s.missing_sats), missing: both(s.missing_cents, s.missing_sats) }); }
  // 754 -> '12:34'
  function clock(sec) { return Math.floor(sec / 60) + ':' + String(sec % 60 + 100).slice(1); }
  // How far down the sun is, in the picture's own units: 34 from the top at the start, under the water (100) at the end.
  function sunAt(left, hold) { return Math.round((34 + 85 * (1 - Math.min(1, Math.max(0, left / hold)))) * 10) / 10; }
  // The text under the code: groups of four, the ends bold, and a long Lightning invoice without its middle.
  function groups(text) {
    var g = B.fours(String(text).replace(/[^0-9a-z]/gi, ''));
    if (g.length > 16) g = g.slice(0, 4).concat('…', g.slice(-4));
    return g.map(function (x, i) { return { text: x, bold: i < 2 || i > g.length - 3 }; });
  }
  function wait(openFor) { return openFor < 120000 ? 3000 : 10000; }
  // What a payment that is in, but not on the sign-up, is told: { title, text }.
  function message(s) {
    if (s.flag === 'dev_real_signup') return { title: T('pay.test.title'), text: T('pay.btc.test.message') };
    return { title: T('pay.flagged.title'), text: T(s.flag === 'already_paid' ? 'pay.btc.flagged.already' : 'pay.btc.flagged.mismatch') };
  }
  // A receipt's sunset is drawn from its number and nothing else, so it is the same whenever it is opened.
  function sunset(number) {
    var next = window.SCSUNSET.seeded(number);
    return { month: 1 + Math.floor(next() * 12), minutes: null, days: Math.floor(next() * 90), seed: number };
  }
  // What the receipt adds under the total: [[label, value]].
  function rows(s) {
    var at = s.paid_at ? new Date(s.paid_at) : null, P = window.SCPAY, day, time;
    if (at) {
      day = at.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      time = at.toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' });
    }
    return [
      [T('pay.btc.receipt.amount'), T('pay.btc.sats', { n: B.grouped(s.amount_sats) })],
      [T('pay.btc.receipt.rate'), units(s.amount_cents, s.amount_sats)[2]],
      [T('pay.btc.receipt.network'), NET[s.network] ? T(NET[s.network].name) : ''],
      [T('pay.btc.receipt.when'), at ? P.dateLong(day) + ', ' + P.clock(time) : ''],
      [T('pay.btc.receipt.number'), s.number],
      [T('pay.btc.receipt.pass'), s.pass_code || '']
    ].filter(function (r) { return r[1]; });
  }

  // What pay.js needs beside its own words: the second button, the line about it, and the label over a receipt's total.
  function offer() { return { label: T('pay.btc.button'), line: T('pay.btc.also'), busy: T('pay.btc.busy') }; }
  function label() { return T('pay.btc.receipt.paid'); }

  // ---------------------------------------------------------------- the invoice

  var SKY = '<svg class="btc-sky" viewBox="0 0 352 132" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'
    + '<defs><linearGradient id="btc-sky" x2="0" y2="1"><stop class="s1"/><stop class="s2" offset=".5"/><stop class="s3" offset=".74"/><stop class="s4" offset=".92"/><stop class="s5" offset="1"/></linearGradient>'
    + '<radialGradient id="btc-glow"><stop class="g1"/><stop class="g2" offset="1"/></radialGradient></defs>'
    + '<rect width="352" height="100" fill="url(#btc-sky)"/><g data-sun><circle r="54" fill="url(#btc-glow)"/><circle class="btc-disc" r="17"/></g>'
    + '<rect class="btc-sea" y="100" width="352" height="32"/><path class="btc-light" d="M174 107h52M182 115h60M166 123h70"/></svg>';

  /* o: { event, box: where it goes after, ask(have), start(): each a promise of { d } or { error } (what pay.js made of
     the answer), done(d): it is over, or gone, leave(): Pay another way, focus: whether a press opened it }. */
  function open(s, o) {
    var h = window.SCPAY.h, net = null, unit = 0, since = Date.now(), ends = 0, asking = false, shut = false, told = {}, lost = 0;
    var next = 0, tick = 0, undo = 0;
    var title = h('h1', { class: 'btc-ev', tabindex: '-1', text: o.event });
    var name = h('p', { class: 'btc-no' }), time = h('span', { class: 'btc-left lk-num', role: 'timer' });
    var held = h('p', { class: 'btc-time' }, [time, h('span', { text: T('pay.btc.held') })]);
    var sky = h('div', { class: 'btc-top' });
    sky.innerHTML = SKY;
    var sun = sky.querySelector('[data-sun]');
    sky.appendChild(h('div', { class: 'btc-name' }, [title, name]));
    sky.appendChild(held);
    var body = h('div', { class: 'btc-body' }), said = h('p', { class: 'sr', role: 'status' });
    var el = h('section', { class: 'btc', 'data-bind': 'invoice' }, [sky, body, said]);

    function left() { return Math.max(0, Math.ceil((ends - Date.now()) / 1000)); }
    // A price that has run out here has run out, whether or not the answer has come.
    function status() { return s.status === 'waiting' && !left() ? 'expired' : s.status; }
    function say(text) { setTimeout(function () { if (!shut) said.textContent = text; }, 60); }
    function once(key, text) { if (!told[key]) { told[key] = 1; if (text) say(text); } }

    function take(n) {
      if (n.number !== s.number) { told = {}; net = null; since = Date.now(); }
      // The same as before keeps its codes; what ran out keeps them too, to be drawn as over. Anything else has codes of its own.
      if (!n.codes && s.codes && (n.at === s.at || n.number === s.number && n.status === 'expired')) n.codes = s.codes;
      s = n;
      ends = Date.now() + s.left_s * 1000;
      if (left() <= 300) told.m5 = 1;
      if (left() <= 60) told.m1 = 1;
    }
    function tock() {
      var l = left(), was = time.textContent;
      time.textContent = clock(l);
      sun.setAttribute('transform', 'translate(200 ' + sunAt(l, s.hold_s) + ')');
      if (s.status !== 'waiting') return;
      if (l <= 60) once('m1', l ? T('pay.btc.left', { n: 1 }) : ''); else if (l <= 300) once('m5', T('pay.btc.left', { n: 5 }));
      if (!l && was && was !== '0:00') { draw(); ask(); }
    }

    function line(text, cls) { return h('p', { class: 'btc-line' + (cls ? ' ' + cls : ''), text: text }); }
    function amount(cents, sats) {
      var list = units(cents, sats), word = h('span', { text: list[unit] });
      return h('div', { class: 'btc-amt' }, [h('p', { class: 'btc-usd lk-num', text: B.dollars(cents) }),
        h('button', { type: 'button', class: 'btc-unit', 'data-act': 'unit', onclick: function () { unit = (unit + 1) % 3; word.textContent = list[unit]; } }, [word, h('span', { class: 'sr', text: '. ' + T('pay.btc.unit') })])]);
    }
    function code(c, k, off) {
      var src = c.image || 'data:image/svg+xml,' + encodeURIComponent(c.svg);
      return h('p', { class: 'btc-code' + (off ? ' off' : '') }, [h('img', { src: src, width: 296, height: 296, alt: off ? '' : T(NET[k].code) })]);
    }
    function copyRow(c) {
      var text = h('span', { class: 'btc-text' }, groups(c.text).map(function (g) { return h(g.bold ? 'b' : 'span', { text: g.text }); }));
      var btn = h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40 btc-copy', 'data-act': 'copy', text: T('pay.btc.copy'), onclick: function () {
        function fail() {
          text.textContent = c.text;
          var r = document.createRange(), pick = getSelection(); r.selectNodeContents(text); pick.removeAllRanges(); pick.addRange(r);
          say(T('pay.btc.copy.fail')); if (!row.nextSibling || !row.nextSibling.classList.contains('btc-fail')) row.after(line(T('pay.btc.copy.fail'), 'btc-fail'));
        }
        if (!navigator.clipboard) return fail();
        navigator.clipboard.writeText(c.text).then(function () {
          btn.textContent = T('pay.btc.copied'); say(T('pay.btc.copied'));
          clearTimeout(undo); undo = setTimeout(function () { btn.textContent = T('pay.btc.copy'); }, 2500);
        }, fail);
      } }), row = h('div', { class: 'btc-row lk-well' }, [text, btn]);
      return row;
    }
    function wallet(c) {
      var a = { class: 'lk-btn lk-sun lk-48 pay-go', 'data-act': 'wallet', text: T('pay.btc.wallet') };
      if (c.link) return h('a', Object.assign(a, { href: c.link }));
      return h('button', Object.assign(a, { type: 'button', onclick: function (e) { var b = e.currentTarget; say(T('pay.btc.sample.wallet')); if (!b.nextSibling || !b.nextSibling.classList.contains('btc-fail')) b.after(line(T('pay.btc.sample.wallet'), 'btc-fail')); } }));
    }
    function pay(k) { var c = s.codes[k]; return [code(c, k), copyRow(c), wallet(c)]; }
    function stages(at) {
      return h('ol', { class: 'btc-stages', 'aria-label': T('pay.btc.stages') }, STAGES.map(function (k, i) {
        return h('li', { class: i < at ? 'done' : i === at ? 'now' : null, 'aria-current': i === at ? 'step' : null, text: T(k) });
      }));
    }
    function choose(k) { net = k; draw(); var b = body.querySelector('[data-net="' + k + '"]'); if (b) b.focus(); }
    function ways(have) {
      return h('div', { class: 'btc-ways lk-seg lk-40', role: 'group', 'aria-label': T('pay.btc.ways') }, have.map(function (k) {
        return h('button', { type: 'button', 'data-net': k, 'aria-pressed': String(k === net), text: T(NET[k].name), onclick: function () { choose(k); } });
      }));
    }
    function fresh(rank) { return h('button', { type: 'button', class: 'lk-btn ' + rank + ' lk-48 pay-go', 'data-act': 'new', text: T('pay.btc.new'), onclick: again }); }
    function link(act, text, on) { return h('button', { type: 'button', class: 'lk-link lk-back btc-other', 'data-act': act, text: text, onclick: on }); }

    function draw() {
      var st = status(), have = s.codes ? Object.keys(NET).filter(function (k) { return s.codes[k]; }) : [], put = [], M = window.SCPAY.message;
      if (s.codes && have.indexOf(net) < 0) net = have[0] || null;
      name.textContent = T('pay.btc.invoice', { number: s.number });
      el.setAttribute('data-status', st);
      held.hidden = st !== 'waiting' && st !== 'expired';
      if (st === 'waiting') {
        put.push(amount(s.amount_cents, s.amount_sats));
        if (have.length > 1) put.push(ways(have));
        // The Lightning invoice can end before the price does.
        if (s.lightning_out) { put.push(line(T('pay.btc.lightning.out'), 'btc-big'), fresh('lk-ledge')); }
        if (have.length) put.push(line(T(NET[net].line)));
        put = put.concat(have.length ? pay(net) : [h('p', { class: 'btc-code btc-none', 'aria-hidden': 'true' })]);
        put.push(stages(0));
        if (s.test) put.push(h('p', { class: 'pay-also pay-test lk-tag', text: T('pay.btc.testing') }));
        once('waiting', T('pay.btc.say.waiting'));
        if (s.lightning_out) once('lightning', T('pay.btc.lightning.out'));
      } else if (st === 'seen') {
        put.push(amount(s.amount_cents, s.amount_sats), stages(1), line(T('pay.btc.seen'), 'btc-big'), line(T('pay.btc.seen.close')));
        once('seen', T('pay.btc.seen') + ' ' + T('pay.btc.seen.close'));
      } else if (st === 'underpaid') {
        var rest = s.codes && s.codes.onchain, text = shortLine(s);
        put.push(M('bad', 'bad', T('pay.btc.short.title'), text));
        if (rest) { net = 'onchain'; put.push(line(T('pay.btc.short.rest'), 'btc-big'), amount(s.missing_cents, s.missing_sats)); put = put.concat(pay('onchain')); }
        else put.push(line(T('pay.btc.short.desk'), 'btc-big'));
        once('short' + s.missing_sats + Boolean(rest), text + ' ' + T(rest ? 'pay.btc.short.rest' : 'pay.btc.short.desk'));
      } else {
        var out = st === 'expired', closed = st === 'closed', head = T(out ? 'pay.btc.out.title' : closed ? 'pay.btc.closed.title' : 'pay.error.title'), why = T(out ? 'pay.btc.out' : closed ? 'pay.btc.closed' : 'pay.btc.failed');
        if (out) put.push(amount(s.amount_cents, s.amount_sats));
        if (out && have.length) put.push(code(s.codes[net], net, true));
        put.push(M(out || closed ? 'info' : 'bad', out || closed ? '' : 'bad', head, why));
        put.push(fresh('lk-sun'));
        once('out', why);
      }
      if (lost > 1) put.push(line(T('pay.error.offline_info'), 'btc-fail'));
      if (st !== 'seen' && st !== 'underpaid') put.push(link('other', T('pay.btc.elsewhere'), o.leave));
      body.textContent = '';
      put.forEach(function (x) { body.appendChild(x); });
      if (window.SCLOOK) window.SCLOOK.init(body);
      tock();
    }

    // An answer: another state of it, or the end of it.
    function got(r) {
      if (shut) return;
      if (r.error) { if (++lost === 2) draw(); return; }
      var was = [s.at, lost > 1, status(), Boolean(s.codes)].join(), n = r.d.invoice;
      lost = 0;
      if (!n || OVER.indexOf(n.status) >= 0) return o.done(r.d);
      take(n);
      if ([s.at, false, status(), Boolean(s.codes)].join() !== was) draw(); else tock();
    }
    function plan() {
      clearTimeout(next);
      if (!shut && !document.hidden && s.status !== 'closed' && s.status !== 'failed') next = setTimeout(ask, wait(Date.now() - since));
    }
    function ask() {
      clearTimeout(next);
      if (asking || shut || document.hidden) return;
      asking = true;
      o.ask(s.codes ? s.at : '').then(function (r) { asking = false; got(r); plan(); });
    }
    function again(e) {
      var b = e.currentTarget;
      b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = T('pay.btc.busy');
      o.start().then(function (r) {
        if (shut) return;
        if (r.error) { draw(); body.querySelector('[data-act="new"]').after(line(r.error, 'btc-fail')); return say(r.error); }
        got(r);
        if (!shut) title.focus({ preventScroll: true });
        plan();
      });
    }
    function seen() { if (document.hidden) clearTimeout(next); else { tock(); ask(); } }

    now = { net: function () { return net; }, ask: ask, close: function () {
      var had = el.contains(document.activeElement);
      shut = true; now = null;
      clearTimeout(next); clearTimeout(undo); clearInterval(tick);
      document.removeEventListener('visibilitychange', seen);
      el.remove();
      return had;
    } };
    take(s);
    o.box.after(el);
    draw();
    if (o.focus) title.focus({ preventScroll: true });
    document.addEventListener('visibilitychange', seen);
    tick = setInterval(tock, 1000);
    if (s.codes) plan(); else ask();
    return now;
  }

  window.SCBTCPAY = { open: open, offer: offer, label: label, rows: rows, message: message, sunset: sunset, units: units, shortLine: shortLine, clock: clock, sunAt: sunAt, groups: groups, wait: wait,
    current: function () { return now; } };
})();
