/* SCSIGNUPS (step 25): the pure parts of the event screen's Waitlist part, a sign-up's team note and "Make a new event
   from this one". No DOM and no calls, so test/signups-page.test.js runs them in Node. A classic script, loaded on
   demand with the event screen's files (SCREEN_FILES in admin.js). */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- the waitlist
  var NOTE_MAX = 500, OFFER_MAX = 20;
  var STATE = {
    waiting: { word: 'Waiting', cls: 'wl-waiting' },
    offered: { word: 'Spot offered', cls: 'wl-offered' },
    signed_up: { word: 'Signed up', cls: 'wl-signed' }
  };

  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // Not signed up yet: waiting, or offered a spot and not signed up since.
  function stillWaiting(c) { return (c.waiting || 0) + (c.offered || 0); }

  // The Waitlist part's top line: "2 spots free, 5 waiting".
  function waitLine(c) {
    var left = stillWaiting(c || {});
    var waiting = left ? count(left, 'waiting', 'waiting') : 'nobody waiting';
    if (!c || c.spots_free == null) return 'No limit on places, ' + waiting;
    if (!c.spots_free) return 'No spots free, ' + waiting;
    return count(c.spots_free, 'spot free', 'spots free') + ', ' + waiting;
  }

  // True when a spot is free and someone is waiting: the line the team acts on.
  function spotFree(c) { return !!(c && c.spots_free && stillWaiting(c)); }

  function stateOf(entry) { return STATE[entry && entry.state] || STATE.waiting; }

  // "2 adults, 1 youth"
  function peopleText(adults, youth) {
    var bits = [];
    if (adults) bits.push(count(adults, 'adult', 'adults'));
    if (youth) bits.push(youth + ' youth');
    return bits.join(', ') || 'Nobody';
  }

  // Who can be offered a spot: everyone not signed up yet.
  function canOffer(entry) { return !!entry && entry.state !== 'signed_up'; }

  // The picked entries still on the list and still able to be offered, in the list's order.
  function picked(entries, selected) {
    return (entries || []).filter(function (e) { return selected[e.id] && canOffer(e); }).map(function (e) { return e.id; });
  }

  // ---------------------------------------------------------------- a sign-up's team note
  // The note as the server will keep it: line breaks as \n, no spaces at either end. Empty removes it.
  function noteText(s) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim(); }
  // Characters as the server counts them (code points, so an emoji is one).
  function noteLength(s) { return Array.from ? Array.from(noteText(s)).length : noteText(s).length; }

  // ---------------------------------------------------------------- a new event from an earlier one
  // What "Make a new event from this one" copies: everything but the web address, the date and the status, and nothing
  // the event holds (sign-ups, results, photos, messages, its waitlist).
  var COPIED = ['name', 'checkin_time', 'start_time', 'sunset_time', 'venue', 'address', 'city', 'kind',
    'fee_adult_cents', 'fee_youth_cents', 'capacity', 'host_fee_cents', 'host_up_to', 'challenges', 'schedule'];
  var NEVER = ['slug', 'event_date', 'status'];

  // The event as GET event answers it -> the fields a new event starts with. Copies, never the event's own lists.
  function copyEvent(e) {
    var x = e || {}, out = {};
    COPIED.forEach(function (k) {
      var v = x[k];
      if (k === 'challenges') v = Array.isArray(v) ? v.slice() : [];
      else if (k === 'schedule') v = (Array.isArray(v) ? v : []).map(function (l) { return { time: l.time, title: l.title, note: l.note == null ? null : l.note }; });
      out[k] = v === undefined ? null : v;
    });
    return out;
  }

  // The fields POST event/create is sent: the copy, with what the New event form says now over it (its name, date,
  // kind, fees, capacity and city; a value the owner emptied stays empty). The server's rules: fees for paid events
  // only, the host fee for hosted ones only. Empty values are left out, so the server's defaults hold. The web address
  // goes beside these, and a new event is always a draft: neither is ever in them.
  function newEventFields(copied, form) {
    var f = {}, c = copied || {}, k;
    COPIED.forEach(function (key) { f[key] = c[key]; });
    for (k in form || {}) if (Object.prototype.hasOwnProperty.call(form, k)) f[k] = form[k];
    if (f.kind !== 'paid') { delete f.fee_adult_cents; delete f.fee_youth_cents; }
    if (f.kind !== 'hosted') { delete f.host_fee_cents; delete f.host_up_to; }
    Object.keys(f).forEach(function (key) {
      if (f[key] == null || f[key] === '' || key === 'slug' || key === 'status') delete f[key];
    });
    if (f.challenges && !f.challenges.length) delete f.challenges;
    return f;
  }

  root.SCSIGNUPS = {
    NOTE_MAX: NOTE_MAX, OFFER_MAX: OFFER_MAX, waitLine: waitLine, spotFree: spotFree, stillWaiting: stillWaiting,
    stateOf: stateOf, peopleText: peopleText, canOffer: canOffer, picked: picked, noteText: noteText, noteLength: noteLength,
    COPIED: COPIED, NEVER: NEVER, copyEvent: copyEvent, newEventFields: newEventFields
  };
})(typeof window !== 'undefined' ? window : globalThis);
