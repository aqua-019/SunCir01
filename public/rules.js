/* SCRULES: the rules the public page and the team portal both follow, as pure functions. A classic script with no
   imports, no keys and no calls to the server. Load it before ui.js on the page and before admin.js in the portal.

   The server has the last word on all of these (lib/challenges.js and supabase/migrations/0008_events_results.sql);
   test/rules.test.js checks that this file and lib/challenges.js agree.

   The calendar: "today" is the day in New York, where the events are. An event is listed from its sign-up until the
   end of its day there. The featured event, which the hero, the countdown, the price, the Register buttons, the dock,
   the spots, the volunteer default and the schedule follow, is the earliest open event dated today or later; if there
   is none, the earliest closed one; if there is none either, nothing (the hero says the next date is coming soon).

   Results: a unit is 'time' (seconds, typed and shown as m:ss) or 'reps'; best is 'low' or 'high'. Equal values share
   a place and the same points, and the next place skips. Points are 10 for first, one fewer for each place after,
   never less than 1. */
(function () {
  'use strict';
  var LIMITS = { time: { min: 1, max: 3599 }, reps: { min: 1, max: 999 } };

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* The day it is in New York at the moment `at` (a Date, or now), as "YYYY-MM-DD". */
  function venueToday(at) {
    var d = at || new Date();
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (x) {
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  }

  /* An event's day as "YYYY-MM-DD", whichever shape it comes in: { event_date } from /api/events, { iso } on the page. */
  function dayOf(e) { return e ? String(e.event_date || e.iso || e.date || '') : ''; }

  /* The events still to come: dated today or later. Their order is kept. */
  function listed(events, today) {
    var t = today || venueToday();
    return (events || []).filter(function (e) { var d = dayOf(e); return !!d && d >= t; });
  }

  /* The event the page leads with: the earliest open one dated today or later, else the earliest closed one, else null. */
  function featured(events, today) {
    var ahead = listed(events, today);
    function first(status) {
      var best = null;
      ahead.forEach(function (e) { if (e.status === status && (!best || dayOf(e) < dayOf(best))) best = e; });
      return best;
    }
    return first('open') || first('closed') || null;
  }

  function isValue(unit, v) {
    var l = LIMITS[unit];
    return !!l && typeof v === 'number' && Math.floor(v) === v && v >= l.min && v <= l.max;
  }

  /* What someone typed into a value box, as the whole number the server keeps. For a time "1:18", "118" and "78" are
     all 78 seconds (one or two digits are seconds; with three or four, the last two are). { ok, value } or { ok, message }. */
  function parseValue(unit, text) {
    var s = typeof text === 'number' ? String(text) : typeof text === 'string' ? text.replace(/^\s+|\s+$/g, '') : '';
    var m, v;
    if (unit === 'reps') {
      var badReps = { ok: false, message: 'Enter the reps as a whole number from 1 to 999.' };
      if (!/^\d{1,3}$/.test(s)) return badReps;
      v = +s;
      return isValue(unit, v) ? { ok: true, value: v } : badReps;
    }
    var bad = { ok: false, message: 'Enter the time as m:ss, such as 1:18, from 0:01 to 59:59.' };
    if (unit !== 'time') return { ok: false, message: 'Pick a challenge.' };
    if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(s))) v = (+m[1]) * 60 + (+m[2]);
    else if (/^\d{1,2}$/.test(s)) v = +s;
    else if ((m = /^(\d{1,2})([0-5]\d)$/.exec(s))) v = (+m[1]) * 60 + (+m[2]);
    else return bad;
    return isValue(unit, v) ? { ok: true, value: v } : bad;
  }

  /* "1:18" for a time, "55" for reps. */
  function formatValue(unit, v) {
    if (typeof v !== 'number' || Math.floor(v) !== v) return '';
    if (unit === 'reps') return String(v);
    return Math.floor(v / 60) + ':' + pad(v % 60);
  }

  function points(place) { return Math.max(1, 11 - place); }

  /* True when a beats b. Equal is not better. */
  function beats(best, a, b) { return best === 'low' ? a < b : a > b; }

  /* Rows { id, name, value } of one challenge, best first, each with place and points (copies; the rows are not
     changed). Among equal values a named row comes before an unclaimed one, then by name, then by id. */
  function rank(rows, best) {
    var low = best === 'low';
    var list = (rows || []).filter(function (r) { return r && typeof r.value === 'number'; }).slice();
    list.sort(function (a, b) {
      return (a.value - b.value) * (low ? 1 : -1) ||
        ((a.name == null) - (b.name == null)) ||
        String(a.name == null ? '' : a.name).localeCompare(String(b.name == null ? '' : b.name), 'en', { sensitivity: 'base' }) ||
        String(a.id == null ? '' : a.id).localeCompare(String(b.id == null ? '' : b.id));
    });
    var place = 0;
    return list.map(function (r, i) {
      if (i === 0 || r.value !== list[i - 1].value) place = i + 1;
      var out = {};
      Object.keys(r).forEach(function (k) { out[k] = r[k]; });
      out.place = place;
      out.points = points(place);
      return out;
    });
  }

  // The announcement banner's days (step 13): New York days as YYYY-MM-DD, inclusive, either may be empty. The server's
  // copy is bannerState in lib/site/render.js; test/rules.test.js keeps the two in agreement.
  function bannerShows(starts, ends, today) {
    var t = today || venueToday();
    return !(starts && t < starts) && !(ends && t > ends);
  }

  // Which of a form's questions apply (step 15). form is a form ({ questions }) or its list of questions. A sign-up
  // question applies when its events are empty or hold the event's slug. With a division ('adult' or 'youth', any
  // case), the questions asked of a person of that division: asked for each person, for everyone or that division.
  // Without one, the questions asked once (on sign-up, ask 'signup'; on the other forms, every one). The server's copy
  // is questionsFor in lib/forms.js; test/rules.test.js keeps the two in agreement.
  function questionsFor(form, opts) {
    var o = opts || {};
    var qs = Array.isArray(form) ? form : (form && Array.isArray(form.questions) ? form.questions : []);
    var event = o.event == null ? null : String(o.event);
    var d = typeof o.division === 'string' && o.division ? o.division.toLowerCase() : null;
    return qs.filter(function (q) {
      if (!q || typeof q !== 'object') return false;
      if (Array.isArray(q.events) && q.events.length && q.events.indexOf(event) < 0) return false;
      if (d === null) return q.ask !== 'person';
      if (q.ask !== 'person') return false;
      var p = q.people || 'everyone';
      return p === 'everyone' || (p === 'adults' && d === 'adult') || (p === 'youth' && d === 'youth');
    });
  }

  window.SCRULES = {
    LIMITS: LIMITS, venueToday: venueToday, bannerShows: bannerShows, dayOf: dayOf, listed: listed, featured: featured, isValue: isValue,
    parseValue: parseValue, formatValue: formatValue, points: points, beats: beats, rank: rank, questionsFor: questionsFor
  };
})();
