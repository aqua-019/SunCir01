/* Activity (#activity, owners; step 27): what the team did, newest first, 50 at a time, in plain words, from the audit
   log. Filters: a person, an event, a kind.

   Each action the portal writes has its sentence in SENTENCES, below: a new action needs one line there (and its kind
   in lib/admin/numbers.js; test/numbers.test.js checks both). An action with no sentence shows as its code, never as
   nothing. The audit log holds ids, codes and counts only; the only names here are the ones the portal already shows
   (the team member's and the event's), never an entrant's, an address or a message's words.

   Adds to SCPORTAL: loadActivity. Takes from SCPORTAL: what portal.js adds, as listed below. Also SCACTIVITY (the
   sentences and the kinds, for the unit tests).

   A classic script, loaded on demand by admin.js (SCREEN_FILES). Every call to the server goes through window.SCADMIN
   (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var h = D && D.h, day = D && D.day;
  var state = P && P.state, bound = P && P.bound, loading = P && P.loading, loaded = P && P.loaded,
    failed = P && P.failed, busy = P && P.busy, messageFor = P && P.messageFor;

  // The kinds to filter by, as lib/admin/numbers.js's ACTIVITY_KINDS names them.
  var KINDS = [['signups', 'Sign-ups and payments'], ['checkin', 'Check-in'], ['results', 'Results'], ['emails', 'Emails'],
    ['site', 'The site'], ['photos', 'Photos'], ['events', 'Events'], ['messages', 'Messages'], ['team', 'The team']];

  // ---------------------------------------------------------------- the words
  // s: the row's words: s.who (the team member's first name, or "PayPal" or "Someone" when nobody on the team did it),
  // s.them (the team member it was about), s.at and s.for (" at the December Circuit", or nothing when the list is
  // already one event's), s.d (the details: numbers and codes), s.n(count, one, many).
  var STATUS = { paid: 'paid', unpaid: 'unpaid', comp: 'comp', free: 'free', refunded: 'refunded' };
  var METHOD = { cash: 'cash', card: 'card', paypal: 'PayPal', venmo: 'Venmo', zelle: 'Zelle', bitcoin: 'Bitcoin', other: 'other' };
  var MESSAGE = { 'new': 'new', read: 'read', done: 'done' };
  // Step 26: a booking request's stage and a volunteer's state, in Messages' own words.
  var STAGE = { 'new': 'New', talking: 'Talking', booked: 'Booked', not_booked: 'Not booked' };
  var VOLUNTEER = { offered: 'moved a volunteer back to Offered', confirmed: 'confirmed a volunteer', not_needed: 'marked a volunteer Not needed' };
  var EVENT_STATUS = { open: 'opened sign-up for', closed: 'closed sign-up for', draft: 'made a draft of', past: 'marked as past' };
  var MEDIA = { photo: 'a photo', video: 'a video' };
  var LIST = { home: 'the home page photos', gallery: 'the gallery', event: 'the photos', flyers: 'the flyers' };
  function money(cents) { return '$' + (Number(cents || 0) / 100).toFixed(2); }

  var SENTENCES = {
    // the team
    sign_in: function (s) { return s.who + ' signed in'; },
    sign_out: function (s) { return s.who + ' signed out'; },
    password_changed: function (s) { return s.who + ' changed their password'; },
    staff_added: function (s) { return s.who + ' added ' + s.them + ' to the team as ' + (s.d.role === 'owner' ? 'an owner' : 'staff'); },
    staff_updated: function (s) {
      var role = Array.isArray(s.d.role) ? s.d.role[1] : null;
      return role ? s.who + ' made ' + s.them + ' ' + (role === 'owner' ? 'an owner' : 'staff') : s.who + ' changed ' + s.them + '’s name';
    },
    staff_deactivated: function (s) { return s.who + ' deactivated ' + s.them; },
    staff_reactivated: function (s) { return s.who + ' re-activated ' + s.them; },
    staff_password_reset: function (s) { return s.who + ' gave ' + s.them + ' a new temporary password'; },
    // messages
    message_status: function (s) {
      return MESSAGE[s.d.to] ? s.who + ' marked a message ' + MESSAGE[s.d.to] : s.who + ' changed a message’s status';
    },
    message_replied: function (s) { return s.who + ' answered a message by email'; },
    message_assigned: function (s) {
      if (s.named) return s.self ? s.who + ' took a message' : s.who + ' handed a message to ' + s.named;
      return Object.prototype.hasOwnProperty.call(s.d, 'to') && s.d.to === null
        ? s.who + ' put a message back for anyone to take' : s.who + ' handed a message to a teammate';
    },
    message_stage: function (s) {
      return STAGE[s.d.to] ? s.who + ' moved a booking request to ' + STAGE[s.d.to] : s.who + ' moved a booking request';
    },
    message_volunteer: function (s) { return s.who + ' ' + (VOLUNTEER[s.d.to] || 'changed a volunteer’s state'); },
    // check-in
    checkin: function (s) { return s.who + ' checked in ' + s.n(s.d.people, 'person', 'people') + s.at; },
    checkin_undo: function (s) { return s.who + ' undid the check-in of ' + s.n(s.d.people, 'person', 'people') + s.at; },
    // sign-ups and payments
    payment: function (s) {
      var how = s.d.method ? ' (' + (METHOD[s.d.method] || s.d.method) + ')' : '';
      return (STATUS[s.d.to] ? s.who + ' marked a sign-up ' + STATUS[s.d.to] : s.who + ' changed how a sign-up paid') + how + s.for;
    },
    payment_started: function (s) { return 'A sign-up started paying ' + money(s.d.amount_cents) + ' online' + s.for; },
    payment_captured: function (s) { return 'PayPal took a payment' + s.for; },
    payment_pending: function (s) { return 'PayPal is holding a payment' + s.for; },
    payment_declined: function (s) { return 'PayPal declined a payment' + s.for; },
    payment_voided: function (s) { return 'A PayPal payment was cancelled' + s.for; },
    payment_flagged: function (s) { return (s.d.reason === 'partial_refund' ? 'PayPal sent part of a payment back' : 'PayPal flagged a payment to check') + s.for; },
    payment_refund_asked: function (s) { return s.who + ' asked PayPal to send ' + money(s.d.amount_cents) + ' back' + s.for; },
    payment_refund_pending: function (s) { return 'PayPal is sending ' + money(s.d.amount_cents) + ' back' + s.for; },
    payment_refund_failed: function (s) { return 'PayPal did not send ' + money(s.d.amount_cents) + ' back' + s.for; },
    payment_refund_arrived: function (s) { return 'PayPal sent the ' + money(s.d.amount_cents) + ' back' + s.for; },
    payment_refunded: function (s) { return 'PayPal refunded a payment' + s.for; },
    payment_reversed: function (s) { return 'PayPal reversed a payment' + s.for; },
    payment_flag_resolved: function (s) { return s.who + ' dealt with a flagged PayPal payment' + s.for; },
    bitcoin_started: function (s) { return 'A Bitcoin invoice for ' + money(s.d.amount_cents) + ' was made' + s.for; },
    bitcoin_seen: function (s) { return 'A bitcoin payment is on its way' + s.for; },
    bitcoin_underpaid: function (s) { return 'A bitcoin payment came in short' + s.for; },
    bitcoin_paid: function (s) { return 'A bitcoin payment came in' + s.for; },
    bitcoin_expired: function (s) { return 'A Bitcoin invoice ran out' + s.for; },
    bitcoin_closed: function (s) { return 'A Bitcoin invoice was closed unpaid' + s.for; },
    bitcoin_failed: function (s) { return 'A bitcoin payment did not go through' + s.for; },
    bitcoin_refunded: function (s) { return 'A bitcoin payment was given back' + s.for; },
    bitcoin_flagged: function (s) { return 'A bitcoin payment needs a look' + s.for; },
    bitcoin_flag_resolved: function (s) { return s.who + ' dealt with a flagged bitcoin payment' + s.for; },
    registration_corrected: function (s) { return s.who + ' corrected a sign-up' + s.for; },
    registration_removed: function (s) { return s.who + ' removed a sign-up' + s.for; },
    registration_note: function (s) { return s.who + ' wrote a note on a sign-up' + s.for; },
    walk_up_added: function (s) {
      var p = Number(s.d.people) || 0;
      return s.who + ' added ' + (p > 1 ? p + ' walk-ups' : 'a walk-up') + s.at;
    },
    waitlist_offered: function (s) {
      var e = Number(s.d.entries) || 0;
      return s.who + ' offered a spot to ' + (e > 1 ? e + ' on the waitlist' : 'someone on the waitlist') + s.for;
    },
    waitlist_removed: function (s) { return s.who + ' took someone off the waitlist' + s.for; },
    waitlist_restored: function (s) { return s.who + ' put someone back on the waitlist' + s.for; },
    waitlist_export: function (s) { return s.who + ' downloaded the waitlist' + s.for; },
    export: function (s) { return s.who + ' downloaded the sign-ups' + s.for; },
    numbers_export: function (s) { return s.who + ' downloaded the numbers'; },
    payments_export: function (s) { return s.who + ' downloaded the payments' + s.for; },
    // emails
    email_queued: function (s) { return s.who + ' sent an email to ' + s.n(s.d.recipients, 'person', 'people') + s.for; },
    email_batch: function (s) { return s.who + ' sent ' + s.n(s.d.taken, 'more email', 'more emails') + s.for; },
    email_stopped: function (s) { return s.who + ' stopped an email' + (s.d.not_sent ? ', ' + s.d.not_sent + ' not sent' : '') + s.for; },
    email_retried: function (s) { return s.who + ' tried ' + s.n(s.d.requeued, 'email', 'emails') + ' again' + s.for; },
    email_test: function (s) { return s.who + ' sent a test email' + s.for; },
    passes_batch: function (s) { return s.who + ' sent ' + s.n(s.d.taken, 'pass', 'passes') + s.for; },
    pass_resent: function (s) { return s.who + ' sent a pass again' + (s.d.new_address ? ' to a new address' : '') + s.for; },
    // events
    event_created: function (s) { return s.who + ' created ' + s.event; },
    event_updated: function (s) {
      var to = s.d.status_to && s.d.status_to !== s.d.status_from ? EVENT_STATUS[s.d.status_to] : null;
      return to ? s.who + ' ' + to + ' ' + s.event : s.who + ' changed the details of ' + s.event;
    },
    event_deleted: function (s) { return s.who + ' deleted ' + s.event; },
    // results
    result_added: function (s) { return s.who + ' added a result' + s.for; },
    result_changed: function (s) { return s.who + ' changed a result' + s.for; },
    result_removed: function (s) { return s.who + ' removed a result' + s.for; },
    results_published: function (s) { return s.who + ' published ' + s.n(s.d.results, 'result', 'results') + s.for; },
    results_unpublished: function (s) { return s.who + ' took the results down' + s.for; },
    episode_set: function (s) { return s.who + ' saved the winners’ episode' + s.for; },
    episode_removed: function (s) { return s.who + ' removed the winners’ episode' + s.for; },
    record_set: function (s) { return s.who + ' set a record' + (s.d.by_hand ? ' by hand' : ''); },
    claim_assigned: function (s) { return s.who + ' assigned a result claim' + s.for; },
    claim_dismissed: function (s) { return s.who + ' dismissed a result claim'; },
    // photos
    media_upload_started: function (s) { return s.who + ' started uploading ' + (MEDIA[s.d.kind] || 'a file'); },
    media_uploaded: function (s) { return s.who + ' uploaded ' + (MEDIA[s.d.kind] || 'a file') + s.for; },
    media_updated: function (s) { return s.who + ' changed ' + (MEDIA[s.d.kind] || 'a file') + s.for; },
    media_placed: function (s) { return s.who + ' put ' + (LIST[s.d.list] || 'the photos') + (s.d.list === 'event' || s.d.list === 'flyers' ? s.for : '') + ' in order'; },
    media_featured: function (s) { return s.who + (s.d.set === false ? ' took a video off the ' : ' chose the video for the ') + (s.d.feature === 'drone' ? 'drone spot' : 'reel'); },
    media_deleted: function (s) { return s.who + ' deleted ' + (MEDIA[s.d.kind] || 'a file') + s.for; },
    media_cleared: function (s) { return s.who + ' cleared ' + s.n(s.d.count, 'unfinished upload', 'unfinished uploads'); },
    // the site
    site_draft_saved: function (s) { return s.who + ' saved a draft of the site'; },
    site_published: function (s) { return s.who + ' published ' + (s.d.version ? 'version ' + s.d.version + ' of ' : '') + 'the site'; },
    site_discarded: function (s) { return s.who + ' discarded the site’s draft'; },
    site_restored: function (s) { return s.who + ' brought back ' + (s.d.from ? 'version ' + s.d.from : 'an earlier version') + ' of the site as a draft'; },
    site_preview_link: function (s) { return s.who + ' made a preview link'; }
  };

  function first(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
  // "the December Circuit"; a name that starts with "The" keeps its own.
  function theEvent(name) { return /^the\s/i.test(name) ? name : 'the ' + name; }

  // The words for one row of GET activity. eventFilter: the slug the list is filtered by, if any.
  function sentence(r, eventFilter) {
    var say = Object.prototype.hasOwnProperty.call(SENTENCES, r.action) ? SENTENCES[r.action] : null;
    if (!say) return r.action;
    var d = r.details || {};
    var paypal = !r.who && /^payment_/.test(r.action);
    var evName = r.event_name ? theEvent(r.event_name) : r.event_slug ? 'the event ' + r.event_slug : 'an event';
    var here = r.event_slug && r.event_slug !== eventFilter && (r.event_name || r.event_slug);
    var s = {
      who: r.who ? first(r.who) : paypal ? 'PayPal' : 'Someone',
      them: r.target_name ? first(r.target_name) : r.target_name === null && r.who ? 'themselves' : 'someone',
      // a message handed to a teammate (step 26): their first name, and whether it was the one who did it
      named: r.target_name ? first(r.target_name) : null,
      self: !!r.target_name && r.target_name === r.who,
      at: here ? ' at ' + evName : '',
      'for': here ? ' for ' + evName : '',
      event: evName,
      d: d,
      n: function (count, one, many) { var c = Number(count) || 0; return c + ' ' + (c === 1 ? one : many); }
    };
    var out;
    try { out = say(s); } catch (e) { out = ''; }
    return out || r.action;
  }

  // ---------------------------------------------------------------- the screen
  var act = { next: null, f: { staff: '', event: '', kind: '' }, seq: 0, drawn: false, lastDay: null, list: null, more: null };
  var NY = 'America/New_York';
  var fmtTime = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-GB', { timeZone: NY, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : null;
  var fmtDay = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-CA', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit' }) : null;
  function dateOf(iso) { return new Date(String(iso).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00')); }

  function select(id, label, first, options, value, onchange) {
    var sel = h('select', { id: id, class: 'lk-field', onchange: onchange }, [h('option', { value: '', text: first })]);
    options.forEach(function (o) { sel.appendChild(h('option', { value: o[0], selected: o[0] === value, text: o[1] })); });
    // Step 34: a filled select from the kit.
    return h('div', { class: 'fld' }, [h('label', { for: id, text: label }), h('span', { class: 'lk-select' }, [sel])]);
  }

  function drawFilters(host, data) {
    var change = function (key) {
      return function (e) { act.f[key] = e.target.value; loadActivity(false); };
    };
    var form = h('form', { class: 'ac-filter', 'data-form': 'activity-filter', novalidate: true, onsubmit: function (e) { e.preventDefault(); } }, [
      select('ac-staff', 'Person', 'Everyone', data.staff.map(function (s) { return [s.id, s.name + (s.active ? '' : ' (deactivated)')]; }), act.f.staff, change('staff')),
      select('ac-event', 'Event', 'Every event', data.events.map(function (e) { return [e.slug, e.name + ' · ' + day(e.event_date)]; }), act.f.event, change('event')),
      select('ac-kind', 'Kind', 'Everything', KINDS, act.f.kind, change('kind'))
    ]);
    act.list = h('div', { class: 'ac-days', 'data-bind': 'activity-list' });
    act.more = h('button', { type: 'button', class: 'lk-btn lk-clear lk-48 ac-more', 'data-act': 'more-activity', hidden: true, text: 'Show older', onclick: function () { loadActivity(true); } });
    host.textContent = '';
    host.appendChild(form);
    host.appendChild(act.list);
    host.appendChild(act.more);
    act.drawn = true;
  }

  function addRows(rows) {
    var group = act.list.lastElementChild && act.list.lastElementChild.querySelector('ul');
    rows.forEach(function (r) {
      var at = dateOf(r.at);
      var key = fmtDay.format(at);
      if (key !== act.lastDay || !group) {
        act.lastDay = key;
        group = h('ul', { class: 'ac-rows lk-panel' });
        act.list.appendChild(h('section', { class: 'ac-day' }, [h('h2', { text: day(key) }), group]));
      }
      // Step 34: the sentence, then who did it and the time, quieter, under it.
      var paypal = !r.who && /^payment_/.test(r.action);
      group.appendChild(h('li', { class: 'ac-row', 'data-action': r.action }, [
        h('span', { class: 'ac-what', text: sentence(r, act.f.event || null) }),
        h('span', { class: 'ac-meta' }, [
          h('span', { class: 'ac-who', text: r.who || (paypal ? 'PayPal' : 'Someone') }), ' · ',
          h('time', { datetime: r.at, text: fmtTime.format(at) })
        ])
      ]));
    });
  }

  // more: the next 50 after the ones on screen; otherwise the list again from the newest, with the filters chosen.
  function loadActivity(more) {
    var host = bound('activity')[0];
    var mine = ++act.seq;
    document.title = 'Activity · Sunset Circuit Team';
    if (!more) { act.next = null; act.lastDay = null; }
    loading();
    if (act.more) busy(act.more, true);
    var f = { staff: act.f.staff, event: act.f.event, kind: act.f.kind, before: more ? act.next : null };
    return A.activity(f).then(function (res) {
      if (act.more) busy(act.more, false);
      if (mine !== act.seq || state.screen !== 'activity') return;
      if (!res.ok || !res.data) {
        if (A.errorOf(res).code === 'not_ready') {
          host.textContent = '';
          act.drawn = false;
          host.appendChild(h('p', { class: 'notice', text: messageFor(res) }));
        }
        return failed(res);
      }
      if (!act.drawn || !host.contains(act.list)) drawFilters(host, res.data);
      if (!more) act.list.textContent = '';
      addRows(res.data.rows);
      if (!act.list.children.length) act.list.appendChild(h('p', { class: 'hint', text: 'Nothing yet.' }));
      act.next = res.data.next;
      act.more.hidden = !act.next;
      loaded();
    });
  }

  window.SCACTIVITY = { SENTENCES: SENTENCES, KINDS: KINDS, sentence: sentence };
  if (P) P.add({ loadActivity: loadActivity });
})();
