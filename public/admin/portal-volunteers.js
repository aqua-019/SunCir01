/* One event's Volunteers part (#event/<slug>/volunteers, owners and staff), step 26: every offer to volunteer at the
   event, grouped by role in the site's order, each with its state (Offered, Confirmed, Not needed) changed with one
   tap, and Reply. At the top, how many are confirmed for each role, and for owners "Email the volunteers" (the
   entrants' composer in portal-email.js, with its own audiences).

   Adds to SCPORTAL: openVolunteers, loadVolunteers. Takes from SCPORTAL: what portal.js adds, as listed below;
   replyPanel, threadOf, VOL_WORD (portal-messages.js); toggleCompose, drawMail, updateMail (portal-email.js). Shares:
   ev (portal-event.js), whose vol holds what GET volunteers answered.

   A classic script, after portal.js and before admin.js. Every call to the server goes through window.SCADMIN
   (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, h = D.h, when = D.when, plural = D.plural, mailto = D.mailto, row = D.row;
  var state = P.state, bound = P.bound, loading = P.loading, loaded = P.loaded, handled = P.handled, failed = P.failed,
    busy = P.busy, note = P.note;
  var replyPanel = P.late('replyPanel'), threadOf = P.late('threadOf'), toggleCompose = P.late('toggleCompose'),
    drawMail = P.late('drawMail'), updateMail = P.late('updateMail');
  var ev;
  P.watch('ev', function (v) { ev = v; });

  var STATES = [['offered', 'Offered'], ['confirmed', 'Confirmed'], ['not_needed', 'Not needed']];

  function openVolunteers() {
    drawVolunteers();
    drawMail();
    loadVolunteers(!ev.vol);
  }

  // manual: the Refresh button or the first load. A quiet reload waits while a reply is open or a state is saving, so
  // nothing typed is drawn away.
  function loadVolunteers(manual) {
    var mine = ev;
    if (!mine.slug || (!manual && (mine.vopen || mine.vsaving))) return;
    var gen = mine.vgen = (mine.vgen || 0) + 1;
    if (manual) loading();
    A.volunteers(mine.slug).then(function (res) {
      if (ev !== mine || mine.vgen !== gen || state.screen !== 'event' || mine.part !== 'volunteers') return;
      if (!res.ok || !res.data) {
        if (!handled(res) && (manual || !mine.vol)) failed(res);
        return;
      }
      if (manual) loaded();
      var sig = JSON.stringify(res.data);
      if (sig === mine.vsig) return;
      mine.vsig = sig;
      mine.vol = res.data;
      drawVolunteers();
      updateMail();
    });
  }

  function tile(big, small) { return h('div', { class: 'lk-well lk-stat' }, [D.num(big, ev.slug + ' ' + small.split(' confirmed')[0]), h('span', { text: small })]); }

  function drawVolunteers() {
    var box = bound('vol')[0], tiles = bound('vol-counts')[0], d = ev.vol;
    var btn = $('[data-act="vol-compose"]');
    if (btn && !btn.getAttribute('data-wired')) { btn.setAttribute('data-wired', '1'); btn.addEventListener('click', toggleCompose); }
    if (!box || !tiles) return;
    box.textContent = '';
    tiles.textContent = '';
    if (!d) return;
    // How many are confirmed for each role the site lists, of how many it needs.
    d.roles.forEach(function (g) {
      if (g.gone) return;
      tiles.appendChild(tile(g.counts.confirmed + (g.need ? ' / ' + g.need : ''), g.name + ' confirmed' + (g.counts.offers ? ' · ' + plural(g.counts.offers, 'offer', 'offers') : '')));
    });
    if (!d.counts.offers) {
      box.appendChild(D.empty('Nobody has offered to volunteer at this event yet. Offers come from the volunteer form on the site.', ['See every volunteer', '#messages/volunteers']));
      return;
    }
    box.appendChild(h('p', { class: 'hint', text: plural(d.counts.offers, 'offer', 'offers') + ', ' + d.counts.confirmed + ' confirmed. ' +
      'The site’s counts go on counting every offer.' }));
    d.roles.forEach(function (g) {
      if (!g.offers.length) return;
      box.appendChild(h('section', { class: 'vol-role', 'aria-label': g.name }, [
        h('h2', { class: 'sub' }, [g.name, ' ', h('span', { class: 'hint', text: g.counts.confirmed + ' confirmed' + (g.need ? ' of ' + g.need + ' needed' : '') })]),
        h('ul', { class: 'msgs lk-rows lk-opens vol-list' }, g.offers.map(offerItem))
      ]));
    });
  }

  // Step 33: an offer's state as a chip: offered gold, confirmed green, not needed quiet.
  var VOL_CHIP = { offered: 'lk-status lk-gold', confirmed: 'lk-status lk-ok', not_needed: 'lk-status lk-quiet' };

  function offerItem(o) {
    var st = o.volunteer_state || 'offered';
    var panel = h('div', { class: 'msg-panel' });
    var name = 'vs-' + o.id;
    var seg = h('div', { class: 'lk-seg lk-40 lk-wrap ev-seg' }, STATES.map(function (s) {
      return h('label', null, [h('input', { type: 'radio', name: name, value: s[0], checked: st === s[0], onchange: function (e) { setState(o, s[0], e.currentTarget); } }), s[1]]);
    }));
    var kv = [];
    if (o.email) {
      var href = mailto(o.email);
      kv = kv.concat(row('Email', href ? h('a', { href: href, text: o.email }) : o.email));
    }
    if (o.phone) kv = kv.concat(row('Phone', h('a', { href: 'tel:' + o.phone.replace(/[^\d+]/g, ''), text: o.phone })));
    kv = kv.concat(row('Offered', when(o.received_at)));
    var thread = threadOf(o, null);
    var acts = h('div', { class: 'row msg-acts' });
    if (o.reply && o.reply.can) {
      acts.appendChild(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', text: 'Reply', 'aria-expanded': ev.vopen === o.id ? 'true' : 'false', onclick: function (e) {
        var b = e.currentTarget;
        if (ev.vopen === o.id) { close(); return; }
        if (ev.vopen) return;
        ev.vopen = o.id;
        b.setAttribute('aria-expanded', 'true');
        var f = replyPanel(o, function () { close(); loadVolunteers(false); }, close);
        panel.appendChild(f);
        f.focusFirst();
      } }));
    }
    function close() {
      ev.vopen = null;
      panel.textContent = '';
      var b = $('button[aria-expanded]', acts);
      if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); }
    }
    return h('li', { class: 'msg vol st-' + st, 'data-vol': o.id }, [
      h('div', { class: 'vol-h' }, [
        h('b', { class: 'msg-name', text: o.name || '(no name)' }),
        h('span', { class: (VOL_CHIP[st] || 'lk-status') + ' lk-24', text: P.VOL_WORD[st] })
      ]),
      thread || (o.text ? h('p', { class: 'msg-text', text: o.text }) : null),
      h('dl', { class: 'kv' }, kv),
      h('fieldset', { class: 'fld' }, [h('legend', { class: 'sr', text: 'State of ' + (o.name || 'this offer') }), seg]),
      acts,
      panel
    ]);
  }

  // One tap: the state is saved, then the list is drawn again from the server.
  function setState(o, to, input) {
    var mine = ev;
    mine.vsaving = (mine.vsaving || 0) + 1;
    busy(input, true);
    A.volunteerState(o.id, to).then(function (res) {
      busy(input, false);
      mine.vsaving -= 1;
      if (ev !== mine) return;
      if (!res.ok || !res.data) {
        failed(res);
        if (!handled(res)) { mine.vsig = null; loadVolunteers(true); }
        return;
      }
      note((o.name || 'They') + ': ' + P.VOL_WORD[to].toLowerCase() + '.');
      mine.vsig = null;
      loadVolunteers(false);
    });
  }

  P.add({ openVolunteers: openVolunteers, loadVolunteers: loadVolunteers });
})();
