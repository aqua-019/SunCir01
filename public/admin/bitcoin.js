/* Bitcoin in the portal (step 51). At the door and in Sign-ups, for owners and staff: Bitcoin asks which of two ways, a
   code on this screen for the person to scan, which marks them paid by itself, or "Already paid me", held, as every way of
   paying by hand is. And on Payments, for owners, "Is Bitcoin ready?", with a sample invoice to show people.

   Loaded the first time either is needed (admin.js's payBitcoin, and with Payments' files). A classic script: it adds
   openBitcoin and drawBitcoin to SCPORTAL. Every call goes through window.SCADMIN (api.js). What a code holds comes from the
   server as a picture (lib/bitcoin/code.js) and is shown as one: it is never kept, and no key is asked for, sent or shown. */
(function () {
  'use strict';
  var A = window.SCADMIN, D = window.SCDOM, P = window.SCPORTAL, h = D.h;
  var NET = { lightning: ['Lightning', 'Instant. Most wallets have it.'], onchain: ['On-chain', 'About ten minutes. Works from any bitcoin wallet.'] };

  function short(cents) { return D.dollars(cents).replace(/\.00$/, ''); }
  function sats(n) { return n.toLocaleString('en-US') + ' sats'; }
  function clock(s) { return Math.floor(s / 60) + ':' + String(s % 60 + 100).slice(1); }

  /* o: { id: the sign-up's, who: its names, cents: what it owes, k: the data-k of the button pressed, out: how many are not
     in yet, paid(): today's way, checkIn(): everyone not in yet, done(): it is paid, or may be: read it again }. */
  function openBitcoin(o) {
    var d = D.dialog({ id: 'btc-dlg', class: 'adm-dlg btc-dlg lk-window lk-solid', 'aria-labelledby': 'btc-h' }, o.k), back = d.onclose;
    var s = null, net = null, ends = 0, next = 0, tick = 0, since = 0, asking = false, moved = false, time = null, word = null;
    var said = h('p', { class: 'btc-said', role: 'status' });

    function fill(full, title, kids) {
      d.classList.toggle('full', full);
      d.textContent = '';
      d.appendChild(h('div', { class: 'adm-dlg-in' }, [
        h('header', { class: 'adm-dlg-h lk-head' }, [h('div', null, [h('h2', { id: 'btc-h', tabindex: '-1', text: title }), h('p', { class: 'hint', text: o.who })]),
          h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Close', onclick: function () { d.close(); } })]),
        h('div', { class: 'adm-dlg-b' }, kids)]));
    }
    function button(text, cls, on) { return h('button', { type: 'button', class: 'lk-btn ' + cls + ' lk-48', text: text, onclick: on }); }

    // ---- the two ways
    function ask(wrong) {
      var hand = button('Already paid me', 'lk-ledge');
      D.hold(hand, function () { return D.paidWords(o.cents, 'Bitcoin', o.out ? 'Everyone not in yet is checked in.' : null); }, function () { d.close(); o.paid(); });
      fill(false, short(o.cents) + ' in bitcoin', [
        button('Show a code', 'lk-sun', function () { start(this); }),
        h('p', { class: 'hint', text: 'They scan it and pay. It marks them paid by itself.' }),
        hand,
        h('p', { class: 'hint', text: 'Press and hold, once the bitcoin has come.' }),
        wrong ? h('p', { class: 'msg-err', role: 'alert', text: wrong }) : null]);
    }
    function start(b) {
      P.busy(b, true);
      A.bitcoin('code', { registration_id: o.id, make: true }).then(function (res) {
        P.busy(b, false);
        if (!d.open) return;
        if (!res.ok) return ask(res.status ? P.messageFor(res) : P.noAnswer('Nothing was taken. Try again when there is a signal.'));
        since = Date.now();
        take(res.data.invoice);
        draw();
        D.$('#btc-h', d).focus();
        plan();
      });
    }

    // ---- the code, on the whole screen
    function left() { return Math.max(0, Math.ceil((ends - Date.now()) / 1000)); }
    function status() { return !s ? 'none' : s.status === 'waiting' && !left() ? 'expired' : s.status; }
    function take(n) {
      if (!n || !s || n.number !== s.number) net = null;
      else if (!n.codes && n.at === s.at) n.codes = s.codes;
      s = n;
      if (s) ends = Date.now() + s.left_s * 1000;
    }
    /** What it says of each state, for the person holding the phone. */
    function words(st) {
      return st === 'waiting' ? 'Waiting for the payment.'
        : st === 'seen' ? 'We can see it. It is final after one confirmation, about 10 minutes. You can close this: they are marked paid by themselves.'
        : st === 'underpaid' ? short(s.amount_cents - s.missing_cents) + ' came, and ' + short(s.missing_cents) + ' (' + sats(s.missing_sats) + ') is missing. ' + (s.codes && s.codes.onchain ? 'This code takes the rest.' : 'An owner sees it on Payments.')
        : st === 'paid' ? 'Paid: ' + short(s.amount_cents) + ' in bitcoin' + (NET[s.network] ? ', ' + NET[s.network][0] : '') + '.'
        : st === 'flagged' ? (s.flag === 'dev_real_signup' ? 'That was a test payment: no bitcoin moved, and they are not marked paid.' : 'It came in, but it does not fit this sign-up. They should not pay again. An owner sees it on Payments.')
        : st === 'none' ? 'This sign-up does not owe anything any more.'
        : st === 'failed' ? 'The payment did not go through. Nothing was taken.' : 'The price ran out. Nothing was taken.';
    }
    function draw() {
      var st = status(), rest = st === 'underpaid', c = s && (st === 'waiting' || rest) && s.codes || {}, have = Object.keys(NET).filter(function (k) { return c[k]; }), kids = [];
      if (have.indexOf(net) < 0) net = have[0];
      time = null;
      if (have.length > 1) kids.push(D.choices('btc-net', have.map(function (k) { return [k, NET[k][0]]; }), net, function (k) { net = k; draw(); D.$('[data-k="btc-net:' + k + '"]', d).focus(); }));
      if (net) {
        kids.push(h('p', { class: 'btc-code' }, [h('img', { src: 'data:image/svg+xml,' + encodeURIComponent(c[net].svg), width: 296, height: 296, alt: 'The ' + NET[net][0] + ' code to scan' })]));
        kids.push(h('p', { class: 'btc-n' }, [h('b', { text: sats(rest ? s.missing_sats : s.amount_sats) }), ' ', rest ? null : time = h('span', { role: 'timer' })]));
        kids.push(h('p', { class: 'hint', text: NET[net][1] }));
      } else kids.push(h('p', { class: 'btc-mark btc-' + st, 'aria-hidden': 'true', text: st === 'paid' ? '✓' : st === 'seen' ? '…' : '!' }));
      kids.push(said);
      if (s && s.test && st === 'waiting') kids.push(h('p', { class: 'hint', text: 'Test mode: no real bitcoin moves.' }));
      if (st === 'waiting' && s.lightning_out) kids.push(h('p', { class: 'hint', text: 'The Lightning code ran out. This one is on-chain.' }));
      if (/^(expired|closed|failed)$/.test(st) || (st === 'waiting' && s.lightning_out)) kids.push(button('Get a new code', 'lk-sun', function () { start(this); }));
      if (st === 'paid' && o.out) kids.push(button(o.out > 1 ? 'Check in everyone (' + o.out + ')' : 'Check in', 'lk-sun', function () { d.close(); o.checkIn(); }));
      fill(true, short(rest ? s.missing_cents : o.cents) + ' in bitcoin', kids);
      if (word !== words(st)) { word = words(st); said.textContent = ''; setTimeout(function () { said.textContent = word; }, 60); }
      if (/^(seen|underpaid|paid|flagged|none)$/.test(st)) moved = true;
      count();
    }
    function count() {
      if (!time) return;
      time.textContent = 'held for ' + clock(left());
      if (!left()) draw();
    }
    // As on the pay page: every 3 seconds, every 10 after two minutes, and not while the screen is off.
    function plan() {
      clearTimeout(next);
      if (d.open && !document.hidden && s && /^(waiting|expired|seen|underpaid)$/.test(s.status)) next = setTimeout(look, Date.now() - since < 120000 ? 3000 : 10000);
    }
    function look() {
      if (asking) return;
      asking = true;
      A.bitcoin('code', { registration_id: o.id, have: s.codes ? s.at : '' }).then(function (res) {
        asking = false;
        if (!d.open) return;
        if (res.ok) {
          var was = s.at + status();
          take(res.data.invoice);
          if (!s || s.at + status() !== was) draw();
        } else if (res.status === 401) return d.close();
        plan();
      });
    }
    function seen() { if (!document.hidden && s) { count(); look(); } }
    function leave() { d.close(); }

    window.addEventListener('hashchange', leave);
    document.addEventListener('visibilitychange', seen);
    tick = setInterval(count, 1000);
    d.onclose = function () {
      clearTimeout(next); clearInterval(tick);
      window.removeEventListener('hashchange', leave);
      document.removeEventListener('visibilitychange', seen);
      d.textContent = '';
      back();
      if (moved) o.done();
    };
    ask();
    d.showModal();
  }

  // ---------------------------------------------------------------- is Bitcoin ready?
  var PART = { key: 'The service\'s key', mode: 'Test or live', settle: 'What becomes of the bitcoin', service: 'The service' };
  var SAYS = {
    set: 'Set. Check now asks the service whether it takes it.', accepted: 'The service takes it.', refused: 'The service does not take it. Copy it again, and look that it is the right one: dev or live.',
    unknown: 'It must say dev or live. It says something else.', dev_on_live: 'Dev, on the live site: nobody can really pay. It must say live, with the live key.',
    live_on_preview: 'Live, but this is not the live site: a test here would take real bitcoin. It must say dev, with the dev key.',
    bitcoin: 'Kept as bitcoin, with the service, until it is sent to a wallet.', dollars: 'Turned into dollars. The service needs a bank account for that.',
    waiting: 'Asked once the key and the mode are right.',
    not_asked: 'Check now asks it.', answers: 'It answers.', silent: 'It did not answer. Check again in a minute.'
  };
  function says(l) {
    return l.code === 'missing' ? 'Not set: ' + l.missing.join(' and ') + '.'
      : l.code === 'fits' ? (l.want === 'live' ? 'Live, on the live site: real bitcoin.' : 'Dev, away from the live site: test money.') : SAYS[l.code];
  }
  /** b: the overview's bitcoin. */
  function drawBitcoin(box, b) {
    var r = P.state.btcReady || b;
    if (!r || !r.lines) { box.hidden = true; return; }
    P.readyCard(box, {
      title: 'Is Bitcoin ready?', key: 'sc-btc-closed', state: r.state, ok: r.state !== 'off', ready: r.state === 'ready',
      head: r.state === 'off' ? 'Paying in bitcoin is off.' : r.state === 'ready' ? 'Bitcoin is ready.' : 'Paying in bitcoin is on.',
      more: r.state === 'off' ? ' Until every line is right the pay page does not speak of it.' : '',
      rows: r.lines.map(function (l) { return [PART[l.part], l, says(l)]; }),
      acts: [h('a', { class: 'lk-btn lk-ledge lk-48', href: '/pay?sample=bitcoin', target: '_blank', rel: 'noopener', text: 'See a sample invoice' })],
      guide: 'https://github.com/aqua-019/SunCir01/blob/main/docs/bitcoin.md', asked: r.checked_at ? 'Asked the service ' + D.when(r.checked_at) + '.' : 'The service has not been asked since this page was opened.',
      check: function () { return A.bitcoin('check', {}); },
      then: function (d) {
        P.state.btcReady = d;
        drawBitcoin(box, b);
        return d.caught ? D.plural(d.caught, 'payment', 'payments') + ' caught up. Refresh to see them.' : d.state === 'ready' ? 'Bitcoin is ready.' : 'Paying in bitcoin is ' + (d.state === 'off' ? 'off.' : 'on.');
      }
    });
  }

  P.add({ openBitcoin: openBitcoin, drawBitcoin: drawBitcoin });
})();
