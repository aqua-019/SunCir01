/* Photos and videos (step 9, owners and staff): an event's Photos part (#event/<slug>/photos) and the Media tab
   (#media and its places), the uploads and the upload queue. Step 40: an event's flyers, in its Photos part.

   Adds to SCPORTAL: openMedia, stopMediaTimer, loadMedia, clearMedia. Takes from SCPORTAL: what portal.js adds, as
   listed below. Shares: ev (portal-event.js), md (replaced here).

   A classic script, after portal.js and before admin.js (index.html loads them in order). Every call to the server
   goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN;
  var D = window.SCDOM, P = window.SCPORTAL;
  var $ = D.$, $all = D.$all, h = D.h, when = D.when, day = D.day, plural = D.plural, fmtClock = D.fmtClock,
    keepPlace = D.keepPlace, putBack = D.putBack, oneLine = D.oneLine, ask = D.ask;
  var state = P.state, bound = P.bound, status = P.status, note = P.note, loading = P.loading, loaded = P.loaded,
    handled = P.handled, failed = P.failed, REFRESH_MS = P.REFRESH_MS, typing = P.typing, partHref = P.partHref,
    isOwner = P.isOwner;
  // Shared with other files (see portal.js): this file's copy follows every P.share.
  var ev;
  P.watch('ev', function (v) { ev = v; });

  // ---------------------------------------------------------------- photos and videos (step 9): owners and staff
  // Two screens share this code: an event's Photos part (#event/<slug>/photos: its items in the board's order, the
  // upload, the photo-permission panel) and the Media tab (#media: every item, the home strip, the gallery, the reel
  // and drone slots, unfinished uploads). md.scope is the event's slug, null for the Media tab, or undefined.
  // Nothing shows as changed until the server says so. Typed words are kept in mdrafts (by item and field) and survive
  // a redraw and a reload, until saved or signed out. Every change can be pressed again safely.
  var M = window.SCMEDIA;
  var MEDIA_OFF_TEXT = 'Uploading is off on this deployment: no photo store (Vercel Blob) is connected. Photos and videos ' +
    'already on the site stay as they are, and their words, order and places can still be changed.';
  var MEDIA_FIELDS = ['caption', 'alt', 'note', 'date_label', 'credit', 'focus', 'event'];
  function freshMedia(scope) {
    return { scope: scope, data: null, sig: null, gen: 0, busy: {}, err: {}, saving: 0, again: false, loadedAt: 0, stale: false, filter: '', target: '', input: null, flyerInput: null, timer: 0 };
  }
  var md;
  P.watch('md', function (v) { md = v; });
  P.share('md', freshMedia(undefined));
  var mdrafts = {};
  // The upload queue: files go up one after another; a failure stops only that file.
  var uploads = [];
  var uploading = null;

  function onMediaScreen() {
    return md.scope === null ? state.screen === 'media' : (md.scope !== undefined && state.screen === 'event' && ev.part === 'photos' && ev.slug === md.scope);
  }
  function mediaHost() { return md.scope === null ? bound('media')[0] : bound('photos')[0]; }
  function openMedia(scope, at) {
    if (md.scope !== scope) {
      stopMediaTimer();
      P.share('md', freshMedia(scope));
      // the other screen's list goes, so no field or file input is on the page twice
      ['media', 'photos'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
    }
    md.place = at || null;
    // The Photos part reloads on the event's own timer; the Media tab has its own.
    if (scope === null && !md.timer) md.timer = setInterval(function () { if (!document.hidden && !typing() && !md.saving && onMediaScreen()) loadMedia(false); }, REFRESH_MS);
    drawMedia();
    loadMedia(!md.data);
  }
  function stopMediaTimer() { clearInterval(md.timer); md.timer = 0; }
  function loadMedia(manual) {
    var mine = md;
    if (mine.scope === undefined) return;
    if (mine.saving) { mine.again = true; return; }
    var gen = ++mine.gen;
    if (manual) loading();
    A.media(mine.scope).then(function (res) {
      if (md !== mine || mine.gen !== gen || !onMediaScreen()) return;
      if (!res.ok || !res.data) {
        if (handled(res)) return;
        if (manual || !mine.data) failed(res);
        if (mine.data) { mine.stale = true; writeMediaUpdated(); }
        return;
      }
      if (manual) loaded();
      mine.stale = false;
      mine.loadedAt = Date.now();
      var sig = JSON.stringify(res.data);
      if (sig === mine.sig) { writeMediaUpdated(); return; }
      mine.sig = sig;
      mine.data = res.data;
      drawMedia();
    });
  }
  function writeMediaUpdated() {
    var line = $('[data-bind="media-updated"]', mediaHost() || document);
    if (!line) return;
    var at = fmtClock.format(new Date(md.loadedAt || Date.now()));
    line.textContent = md.stale ? 'Could not reload at ' + fmtClock.format(new Date()) + '. This list is from ' + at + '.' : 'Updated ' + at + '.';
    line.classList.toggle('stale', md.stale);
  }

  // An item or the places as the server answered them, put in the list on screen.
  function applyItem(m) {
    if (!md.data || !m || !m.id) return;
    var i = md.data.items.map(function (x) { return x.id; }).indexOf(m.id);
    var here = md.scope === null || m.event === md.scope;
    if (i >= 0 && here) md.data.items[i] = m;
    else if (i >= 0) md.data.items.splice(i, 1);
    else if (here) md.data.items.unshift(m);
    md.sig = null;
  }
  function applyPlaces(p) { if (md.data && p) { md.data.places = p; md.sig = null; } }

  // Sends one change. key marks what is busy; done(data) returns the note to show.
  // Where the site document uses an item (step 13: GET media's on_site, live and in the draft), in words, or null.
  function usedOn(m) {
    var o = m && m.on_site, live = o && Array.isArray(o.published) ? o.published : [], draft = o && Array.isArray(o.draft) ? o.draft : [];
    var onlyDraft = draft.filter(function (x) { return live.indexOf(x) < 0; });
    if (!live.length && !onlyDraft.length) return null;
    var cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
    return (live.length ? 'Used on the site: ' + live.join(', ') + '.' : '') + (onlyDraft.length ? (live.length ? ' ' : '') + 'In the draft: ' + cap(onlyDraft.join(', ')) + '.' : '');
  }
  function delWarn(m) {
    return m.storage === 'site' ? 'It comes off the site; its file stays in the site\'s own folder.' : 'Its files are deleted from the photo store for good.';
  }
  // Step 34: hiding or deleting an item the site uses asks in the kit's alert (step 33's), Cancel first: where it is used,
  // what the action does, then Keep it shown or Keep it, and Hide it anyway or Delete it anyway (Ink). On Cancel the
  // focus goes back to what was pressed.
  function askUsed(m, what, from, yes) {
    var hide = what === 'hide';
    ask({ id: 'mu-dlg', kicker: 'On the site', title: (hide ? 'Hide ' : 'Delete ') + '“' + itemName(m) + '”?',
      text: usedOn(m) + (hide ? ' Hiding it takes it off the page.' : ' Deleting it takes it off the page for good. ' + delWarn(m)),
      no: hide ? 'Keep it shown' : 'Keep it', yes: hide ? 'Hide it anyway' : 'Delete it anyway', from: from }, yes);
  }

  function mrun(key, call, done) {
    var mine = md;
    if (mine.busy[key]) return;
    mine.busy[key] = true;
    mine.saving++;
    mine.gen++;
    delete mine.err[key];
    drawMedia();
    call().then(function (res) {
      delete mine.busy[key];
      mine.saving--;
      if (md !== mine || !state.me) return;
      if (res.ok && res.data) {
        var text = done(res.data);
        if (text) note(text);
      } else if (!handled(res)) {
        var why = res.status === 0
          ? 'Not confirmed: the portal could not be reached, so this may not have been saved. The list shows what was last confirmed. Pressing again is safe.'
          : 'Not saved. ' + (A.errorOf(res).message || 'Something went wrong.');
        mine.err[key] = why;
        status(why);
      }
      mine.again = true;
      if (onMediaScreen()) drawMedia();
      if (!mine.saving && mine.again) { mine.again = false; loadMedia(false); }
    });
  }

  function mval(m, k) {
    var key = m.id + ':' + k;
    if (Object.prototype.hasOwnProperty.call(mdrafts, key)) return mdrafts[key];
    return m[k] == null ? '' : String(m[k]);
  }
  // The fields typed over what was saved: { field: value } with '' sent as null.
  function mchanges(m) {
    var out = {};
    MEDIA_FIELDS.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(mdrafts, m.id + ':' + k)) return;
      var now = k === 'event' ? mdrafts[m.id + ':' + k] : oneLine(mdrafts[m.id + ':' + k]);
      var was = m[k] == null ? '' : String(m[k]);
      if (now !== was) out[k] = now === '' ? null : now;
    });
    return out;
  }
  function dropMediaDrafts(m, fields) {
    (fields || MEDIA_FIELDS).forEach(function (k) { delete mdrafts[m.id + ':' + k]; });
  }
  function markDirty(m) {
    var b = $('[data-save="' + m.id + '"]', mediaHost() || document);
    if (b) b.disabled = !Object.keys(mchanges(m)).length || !!md.busy[m.id + ':save'];
  }

  function itemName(m) { return m.caption || (m.kind === 'video' ? 'Untitled video' : 'Untitled photo'); }
  function seconds(n) { n = Math.round(Number(n) || 0); return Math.floor(n / 60) + ':' + ('0' + (n % 60)).slice(-2); }
  function eventOrder(d) {
    return d.items.filter(function (m) { return m.status === 'ready' && m.event === md.scope && m.event_position != null; })
      .sort(function (a, b) { return a.event_position - b.event_position; });
  }
  // Step 40: a flyer is a photo with a place among its event's flyers (flyer_position, 1 to 3). It has its own list and
  // is in neither the event's photos nor the gallery on the site. It keeps its place in the event's order, which holds
  // every ready item: a move among the photos leaves each flyer where it is.
  var FLYERS_MAX = 3;
  function isFlyer(m) { return m.flyer_position != null; }
  function flyersOf(d) {
    return d.items.filter(function (m) { return isFlyer(m) && m.event === md.scope; }).sort(function (a, b) { return a.flyer_position - b.flyer_position; });
  }
  function idsOf(list) { return list.map(function (m) { return m.id; }); }
  function placePhotos(ids, key, text) {
    var i = 0;
    place('event', eventOrder(md.data).map(function (m) { return isFlyer(m) ? m.id : ids[i++]; }), key, text);
  }
  // The event's recap video: the first of its photos and videos.
  function isRecap(m, d) {
    return m.kind === 'video' && !!m.event && m.event_position != null && !d.items.some(function (x) {
      return x.event === m.event && x.event_position != null && x.event_position < m.event_position && !isFlyer(x);
    });
  }
  function byId(d, id) { return d.items.filter(function (m) { return m.id === id; })[0] || null; }
  function moved(ids, id, by) {
    var i = ids.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return null;
    var out = ids.slice();
    out[i] = ids[j];
    out[j] = id;
    return out;
  }
  function place(list, ids, key, text) {
    mrun(key, function () { return A.mediaPlace(list, md.scope, ids); }, function (d) {
      applyPlaces(d.places);
      if (list === 'event' && md.data) d.ids.forEach(function (id, i) { var m = byId(md.data, id); if (m) m.event_position = i + 1; });
      if (list === 'flyers' && md.data) md.data.items.forEach(function (m) { if (m.event === md.scope) m.flyer_position = d.ids.indexOf(m.id) + 1 || null; });
      return text;
    });
  }

  // The class says where it is drawn, for its optimized copies (step 38).
  var PLACE = { 'md-thumb': 'portal_card', 'md-feat-img': 'portal_feature', 'md-strip-img': 'portal_strip', 'md-mini-img': 'portal_mini', 'md-fly-img': 'portal_flyer' };
  function thumbOf(m, cls) {
    if (m.status !== 'ready' || !m.thumb_url) return h('div', { class: 'md-ph ' + (cls || ''), 'aria-hidden': 'true' }, [m.status === 'ready' ? '' : 'Not finished']);
    var img = D.photo(m, PLACE[cls], { alt: '', loading: 'lazy', decoding: 'async', class: cls });
    if (m.focus) img.style.objectPosition = m.focus;
    return img;
  }
  // Step 33: a photo's marks as the kit's chips: on the site a green status chip, an upload not finished an error chip,
  // the rest outline tags.
  function mtag(text, cls) { return h('span', { class: (cls === 'ok' ? 'lk-status lk-ok' : cls === 'warn' ? 'lk-status lk-err' : 'lk-tag') + ' lk-24', text: text }); }

  function itemTags(m, d, first) {
    var t = [];
    if (isFlyer(m)) t.push(mtag('Flyer ' + m.flyer_position));
    if (m.status !== 'ready') t.push(mtag(m.unfinished ? 'Unfinished upload' : 'Uploading', 'warn'));
    else t.push(m.visible ? mtag('On the site', 'ok') : mtag('Hidden'));
    if (m.kind === 'video') t.push(mtag('Video' + (m.duration ? ' ' + seconds(m.duration) : '')));
    if (m.kind === 'video' && first) t.push(mtag('Recap video'));
    if (m.home_position) t.push(mtag('Home ' + m.home_position));
    if (m.gallery_position && !isFlyer(m)) t.push(mtag('Gallery ' + m.gallery_position));
    if (m.feature === 'reel') t.push(mtag('The reel'));
    if (m.feature === 'drone') t.push(mtag('Drone recap'));
    if (md.scope === null) t.push(h('span', { class: 'md-ev', text: m.event ? (m.event_name || m.event) + (m.event_date ? ' · ' + day(m.event_date) : '') : 'Not on an event' }));
    return h('p', { class: 'md-tags' }, t);
  }

  function mfield(m, k, label, max, hint, rows) {
    var id = 'md-' + m.id + '-' + k;
    var input = h(rows ? 'textarea' : 'input', { id: id, class: 'lk-field', type: rows ? null : 'text', rows: rows || null, maxlength: max, autocomplete: 'off', 'data-k': 'md:' + m.id + ':' + k,
      oninput: function (e) { mdrafts[m.id + ':' + k] = e.target.value.replace(/[\r\n]+/g, ' '); markDirty(m); } });
    input.value = mval(m, k);
    return h('div', { class: 'fld' }, [h('label', { for: id, text: label }), input, hint ? h('p', { class: 'hint', text: hint }) : null]);
  }
  function eventPicker(m, d) {
    var id = 'md-' + m.id + '-event', cur = mval(m, 'event');
    var sel = h('select', { id: id, class: 'lk-field', 'data-k': 'md:' + m.id + ':event', onchange: function (e) { mdrafts[m.id + ':event'] = e.target.value; markDirty(m); } },
      [h('option', { value: '', text: 'Not on an event' })].concat(d.events.map(function (e) {
        return h('option', { value: e.slug, text: (e.name || e.slug) + (e.event_date ? ' · ' + day(e.event_date) : '') });
      })));
    sel.value = cur;
    return h('div', { class: 'fld' }, [h('label', { for: id, text: 'Event' }), sel]);
  }

  // What the photo shows; for a flyer (step 40) what it says, in a box with room for it.
  function altField(m) {
    return isFlyer(m)
      ? mfield(m, 'alt', 'What the flyer says', 160, 'The event, the date, the time and the price, in words, for people who cannot see it. Needed before it shows on the site.', 3)
      : mfield(m, 'alt', 'Alt text', 160, 'What the photo shows, for people who cannot see it. Needed before it shows on the site.');
  }
  // The parts an item's card and a flyer's card (step 40) share: Save changes, Show on the site, Delete, Open the file,
  // what went wrong, and who.
  function saveButton(m) {
    var busy = !!md.busy[m.id + ':save'];
    return h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', 'data-save': m.id, disabled: !Object.keys(mchanges(m)).length || busy,
      text: busy ? 'Saving…' : 'Save changes', onclick: function () {
        var ch = mchanges(m);
        if (!Object.keys(ch).length) return;
        mrun(m.id + ':save', function () { return A.mediaUpdate(m.id, ch); }, function (r) {
          dropMediaDrafts(m, Object.keys(ch));
          applyItem(r.media);
          return isFlyer(m) && !isFlyer(r.media) ? 'Saved. It moved, so it is not a flyer any more.' : 'Saved.';
        });
      } });
  }
  // Step 33: Show on the site is the kit's switch. Turning off an item the site document uses first says where (step
  // 13); step 34: in the kit's alert, Keep it shown first and Hide it anyway last. The switch stays on until then.
  function visSwitch(m) {
    var setVis = function () {
      var ch = m.visible ? {} : mchanges(m);
      ch.visible = !m.visible;
      mrun(m.id + ':vis', function () { return A.mediaUpdate(m.id, ch); }, function (r) {
        dropMediaDrafts(m, Object.keys(ch));
        applyItem(r.media);
        return r.media.visible ? 'It is on the site now.' : 'Hidden. It keeps its places and comes back to them when shown.';
      });
    };
    return h('label', { class: 'md-vis' }, [h('input', { type: 'checkbox', role: 'switch', class: 'lk-switch', checked: !!m.visible, disabled: !!md.busy[m.id + ':vis'],
      'data-k': 'md:' + m.id + ':vis', onchange: function () {
        if (m.visible && usedOn(m)) { this.checked = true; askUsed(m, 'hide', this, setVis); return; }
        setVis();
      } }), h('span', { text: 'Show on the site' })]);
  }
  function deleteButton(m) {
    var busy = !!md.busy[m.id + ':del'];
    var del = function () {
      mrun(m.id + ':del', function () { return A.mediaDelete(m.id); }, function (r) {
        if (md.data) md.data.items = md.data.items.filter(function (x) { return x.id !== m.id; });
        applyPlaces(r.places);
        dropMediaDrafts(m);
        return 'Deleted.';
      });
    };
    return h('button', { type: 'button', class: 'lk-btn lk-cut lk-40', disabled: busy, text: busy ? 'Deleting…' : 'Delete', onclick: function () {
      // Step 34: for a photo the site uses the alert says where too, and what Delete does there.
      if (usedOn(m)) { askUsed(m, 'del', this, del); return; }
      ask({ title: 'Delete ' + (isFlyer(m) ? 'this flyer' : m.kind === 'video' ? 'this video' : 'this photo') + '?', text: delWarn(m), yes: 'Delete', from: this }, del);
    } });
  }
  function fileLink(m) { return h('a', { class: 'lnk', href: m.url, target: '_blank', rel: 'noopener', text: 'Open the file' }); }
  function itemErr(m, keys) {
    var err = keys.map(function (k) { return md.err[m.id + ':' + k]; }).filter(Boolean)[0];
    return err ? h('p', { class: 'msg-err', role: 'alert', text: err }) : null;
  }
  function whoLine(m) {
    var who = [m.uploaded_by ? 'Uploaded by ' + m.uploaded_by + (m.uploaded_at ? ', ' + when(m.uploaded_at) : '') : m.storage === 'site' ? 'From the current site' : null,
      m.changed_by ? 'Changed by ' + m.changed_by + (m.changed_at ? ', ' + when(m.changed_at) : '') : null].filter(Boolean).join(' · ');
    return who ? h('p', { class: 'hint md-who', text: who }) : null;
  }

  function itemCard(m, d, i, order) {
    var key = function (k) { return m.id + ':' + k; };
    var isBusy = function (k) { return !!md.busy[key(k)]; };
    var kids = [thumbOf(m, 'md-thumb')];
    var body = h('div', { class: 'md-body' });
    body.appendChild(itemTags(m, d, isRecap(m, d)));

    if (m.status !== 'ready') {
      body.appendChild(h('p', { class: 'hint', text: m.unfinished
        ? 'Started ' + when(m.uploaded_at) + ' and never finished. It is not on the site.'
        : 'Its files are on their way, or the upload stopped. It is not on the site.' }));
    } else {
      var vid = m.kind === 'video';
      var form = h('div', { class: 'md-fields' }, [
        mfield(m, 'caption', vid ? 'Title' : 'Caption', 80, vid ? 'Needed before it shows on the site.' : null),
        vid ? null : altField(m),
        mfield(m, 'date_label', 'Date', 30, 'Shown under the caption, such as Sep 12, 2026.'),
        mfield(m, 'credit', 'Credit', 60, null),
        mfield(m, 'note', 'Note', 120, null),
        vid ? null : mfield(m, 'focus', 'Focus point', 11, 'Where the crop centres, across then down, such as 50% 24%. Empty is the middle.'),
        eventPicker(m, d)
      ]);
      body.appendChild(form);
    }

    var acts = [];
    if (m.status === 'ready') {
      acts.push(saveButton(m), visSwitch(m));
      if (md.scope && order.length > 1 && m.event === md.scope) {
        var ids = idsOf(order);
        acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', disabled: i === 0 || isBusy('up'), 'aria-label': 'Move ' + itemName(m) + ' up', text: 'Up',
          onclick: function () { var to = moved(ids, m.id, -1); if (to) placePhotos(to, key('up'), 'Moved up.'); } }));
        acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', disabled: i === ids.length - 1 || isBusy('down'), 'aria-label': 'Move ' + itemName(m) + ' down', text: 'Down',
          onclick: function () { var to = moved(ids, m.id, 1); if (to) placePhotos(to, key('down'), 'Moved down.'); } }));
        if (m.kind === 'video' && i > 0) {
          acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', disabled: isBusy('recap'), text: 'Use as the recap video', onclick: function () {
            placePhotos([m.id].concat(ids.filter(function (x) { return x !== m.id; })), key('recap'), 'It is the recap video now: first on the event\'s page.');
          } }));
        }
      }
      if (md.scope && m.kind === 'photo' && m.event === md.scope) {
        var fly = flyersOf(d), full = fly.length >= FLYERS_MAX;
        acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', disabled: full || isBusy('fly'), text: full ? 'Three flyers already' : 'Use as a flyer', onclick: function () {
          place('flyers', idsOf(fly).concat(m.id), key('fly'), m.visible ? 'It is a flyer now, on the site.' : 'It is a flyer now, hidden until you show it.');
        } }));
      }
      if (md.scope === null) {
        var home = d.places.home, gal = d.places.gallery;
        if (m.kind === 'photo' && home.indexOf(m.id) < 0) {
          acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', disabled: home.length >= 4 || isBusy('home'),
            text: home.length >= 4 ? 'Home strip is full' : 'Put on the home strip', onclick: function () { place('home', home.concat(m.id), key('home'), 'On the home strip.'); } }));
        }
        if (gal.indexOf(m.id) < 0 && !isFlyer(m)) {
          acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', disabled: isBusy('gal'), text: 'Add to the gallery',
            onclick: function () { place('gallery', gal.concat(m.id), key('gal'), 'Added to the end of the gallery.'); } }));
        }
        if (m.kind === 'video') {
          [['reel', 'Use as the reel'], ['drone', 'Use as the drone recap']].forEach(function (f) {
            if (m.feature === f[0]) return;
            acts.push(h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', disabled: isBusy('feat'), text: f[1], onclick: function () {
              mrun(key('feat'), function () { return A.mediaFeature(m.id, f[0]); }, function (r) { applyItem(r.media); applyPlaces(r.places); return f[0] === 'reel' ? 'It is the reel now.' : 'It is the drone recap now.'; });
            } }));
          });
        }
      }
    }
    if (m.can_delete) acts.push(deleteButton(m));
    if (m.status === 'ready' && m.url) acts.push(fileLink(m));
    body.appendChild(h('div', { class: 'md-acts' }, acts));
    [itemErr(m, ['save', 'vis', 'up', 'down', 'recap', 'fly', 'home', 'gal', 'feat', 'del']), whoLine(m)].forEach(function (el) { if (el) body.appendChild(el); });
    kids.push(body);
    return h('li', { class: 'md-item' + (m.visible ? '' : ' hidden-item'), 'data-mid': m.id }, kids);
  }

  // ---- an event's flyers (step 40): up to three pictures, in order. Each is a photo on the event with one field, what
  // it says; the switch, the order and Delete are a photo's own.
  function flyerCard(m, i, list) {
    var ids = idsOf(list), name = 'flyer ' + (i + 1);
    var busy = function (k) { return !!md.busy[m.id + ':' + k]; };
    var move = function (k, by, words, text) {
      return h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', disabled: !moved(ids, m.id, by) || busy(k), 'aria-label': 'Move ' + name + ' ' + words, text: text,
        onclick: function () { var to = moved(ids, m.id, by); if (to) place('flyers', to, m.id + ':' + k, 'Moved ' + words + '.'); } });
    };
    return h('li', { class: 'md-fly' + (m.visible ? '' : ' hidden-item'), 'data-mid': m.id }, [
      h('div', { class: 'lk-media md-fly-m' }, [thumbOf(m, 'md-fly-img')]),
      h('div', { class: 'md-fly-h' }, [
        h('p', { class: 'md-tags' }, [mtag('Flyer ' + (i + 1)), m.visible ? mtag('On the site', 'ok') : mtag('Hidden')]),
        visSwitch(m),
        list.length > 1 ? h('span', { class: 'md-mini-acts' }, [move('fup', -1, 'up', 'Up'), move('fdown', 1, 'down', 'Down')]) : null
      ]),
      h('div', { class: 'md-fly-b' }, [
        altField(m),
        h('div', { class: 'md-acts' }, [
          saveButton(m),
          h('button', { type: 'button', class: 'lk-btn lk-clear lk-40', disabled: busy('fout'), 'aria-label': 'Not a flyer: take ' + name + ' off the flyers', text: 'Not a flyer', onclick: function () {
            place('flyers', ids.filter(function (x) { return x !== m.id; }), m.id + ':fout', 'Not a flyer any more. It is with the photos on this event.');
          } }),
          m.can_delete ? deleteButton(m) : null,
          m.url ? fileLink(m) : null
        ]),
        itemErr(m, ['save', 'vis', 'fup', 'fdown', 'fout', 'del']),
        whoLine(m)
      ])
    ]);
  }
  function flyersBox(d) {
    var list = flyersOf(d), off = !d.media.configured;
    var going = uploads.filter(function (u) { return u.flyer && u.scope === md.scope && u.state !== 'failed'; }).length;
    var full = list.length + going >= FLYERS_MAX;
    // One file input, kept across redraws, as the photos' own is.
    if (!md.flyerInput) {
      md.flyerInput = h('input', { type: 'file', class: 'sr', 'data-k': 'md:flyer', accept: 'image/*', onchange: function (e) {
        var files = Array.prototype.slice.call(e.target.files || [], 0, 1);
        e.target.value = '';
        if (files.length && md.data) { enqueue(files, md.scope, md.data.limits, true); drawMedia(); }
      } });
    }
    md.flyerInput.disabled = off || full;
    return h('section', { class: 'md-flyers lk-panel', 'aria-labelledby': 'md-fly-h' }, [
      h('div', { class: 'md-meter-h' }, [h('h2', { id: 'md-fly-h', text: 'Flyers (up to 3)' }), h('a', { class: 'help-q', href: '#help/flyer', 'aria-label': 'Help: put a flyer on an event', text: '?' })]),
      h('p', { class: 'hint', text: 'The event\'s card on the site shows the first one, and See the flyer opens them all, to download or share. A flyer is a picture: a PDF is not taken.' }),
      list.length ? h('ol', { class: 'md-fly-list' }, list.map(function (m, i) { return flyerCard(m, i, list); }))
        : h('p', { class: 'md-fly-none lk-dash', text: 'No flyer yet.' }),
      h('label', { class: 'lk-btn lk-ledge lk-48 md-choose' + (md.flyerInput.disabled ? ' disabled' : '') }, ['Upload a flyer', md.flyerInput]),
      off ? h('p', { class: 'hint', text: 'Uploading is off on this deployment: use a photo already on this event.' })
        : full ? h('p', { class: 'hint', text: 'That is all three. Take one off the flyers, or delete it, to add another.' }) : null,
      h('ul', { class: 'md-queue', 'data-bind': 'flyer-queue', 'aria-live': 'polite' })
    ]);
  }

  // ---- the storage meter, the permission panel, the upload box
  // Step 34: the kit's bar with its words ("412 MB of 1,000 MB"): --tide, gold with "Nearly full" from 80%, --err with
  // its sign and "Full: uploads stop" from 95% (the server refuses an upload that would pass it).
  function meterBox(s) {
    var share = s.share == null ? null : Math.max(0, Math.min(1, Number(s.share) || 0));
    var level = s.full ? 'lk-err' : s.warn ? 'lk-gold' : 'lk-tide';
    var word = s.full ? h('span', { class: 'lk-status lk-err lk-24 md-meter-w' }, [h('span', { class: 'lk-sign md-sign', 'aria-hidden': 'true', text: '!' }), 'Full: uploads stop'])
      : s.warn ? h('span', { class: 'lk-status lk-gold lk-24 md-meter-w', text: 'Nearly full' }) : null;
    return h('section', { class: 'md-meter lk-panel', 'aria-labelledby': 'md-meter-h' }, [
      h('div', { class: 'md-meter-h' }, [h('h2', { id: 'md-meter-h', text: 'Photo store' }), word]),
      share == null ? null : h('div', { class: 'lk-meter-row' }, [
        h('meter', { class: 'lk-meter ' + level, min: '0', max: '1', value: String(share), 'aria-labelledby': 'md-meter-h', 'aria-describedby': 'md-meter-n' }),
        h('span', { class: 'md-meter-n', id: 'md-meter-n', text: s.text })
      ]),
      share == null ? h('p', { class: 'md-meter-n', text: s.text }) : null,
      s.full ? h('p', { class: 'md-meter-t', text: 'New uploads are refused until there is room. Delete photos or videos nobody needs first.' })
        : s.warn ? h('p', { class: 'md-meter-t', text: 'The photo store is over 80% full. Delete photos or videos nobody needs before it fills up.' }) : null
    ]);
  }
  function permissionBox(p) {
    if (!p) return null;
    var kids = [h('h2', { text: 'Photo permission' })];
    if (!p.people) kids.push(h('p', { text: 'Nobody has signed up for this event yet.' }));
    else if (!p.no_permission) kids.push(h('p', { text: 'Everyone signed up (' + plural(p.people, 'person', 'people') + ') gave photo permission.' }));
    else {
      kids.push(h('p', null, [h('b', { text: plural(p.no_permission, 'person', 'people') + ' of ' + p.people }), ' did not give photo permission. Leave them out of photos you show:']));
      kids.push(h('p', { class: 'md-names', text: p.names.join(', ') }));
    }
    if (p.privacy_notes) kids.push(h('p', { text: plural(p.privacy_notes, 'sign-up', 'sign-ups') + ' sent a privacy note. Read ' + (p.privacy_notes === 1 ? 'it' : 'them') + ' on the sign-up before showing photos.' }));
    if (p.no_permission || p.privacy_notes) {
      kids.push(h('p', null, [h('a', { href: partHref(md.scope, 'signups'), text: 'See them in Sign-ups', onclick: function () {
        var r = $('[data-form="ev-filter"] input[value="no_photos"]');
        if (r) { r.checked = true; ev.filter = 'no_photos'; }
      } }), ' (the No photos filter).']));
    }
    return h('section', { class: 'md-perm lk-panel' + (p.no_permission ? ' warn' : '') }, kids);
  }

  function uploadBox(d) {
    var off = !d.media.configured;
    var kids = [h('h2', { text: 'Add photos and videos' })];
    if (off) kids.push(h('p', { class: 'notice', text: MEDIA_OFF_TEXT }));
    if (md.scope === null) {
      var sel = h('select', { id: 'md-target', 'data-k': 'md:target', disabled: off, onchange: function (e) { md.target = e.target.value; } },
        [h('option', { value: '', text: 'Not on an event' })].concat(d.events.map(function (e) {
          return h('option', { value: e.slug, text: (e.name || e.slug) + (e.event_date ? ' · ' + day(e.event_date) : '') });
        })));
      sel.value = md.target;
      kids.push(h('div', { class: 'fld' }, [h('label', { for: 'md-target', text: 'Add them to' }), sel]));
    }
    // One file input per screen, kept across redraws: a phone's picker may answer after a reload has redrawn the list.
    if (!md.input) {
      md.input = h('input', { type: 'file', class: 'sr', multiple: true, 'data-k': 'md:files',
        accept: 'image/*,video/mp4,video/quicktime,.mp4,.mov,.m4v', onchange: function (e) {
          var files = Array.prototype.slice.call(e.target.files || []);
          e.target.value = '';
          if (files.length && md.data) enqueue(files, md.scope === null ? (md.target || null) : md.scope, md.data.limits);
        } });
    }
    md.input.disabled = off;
    kids.push(h('label', { class: 'lk-btn lk-sun lk-48 md-choose' + (off ? ' disabled' : '') }, ['Choose photos or videos', md.input]));
    kids.push(h('p', { class: 'hint', text: 'Photos are made smaller on this phone and lose their location and camera details before they go up. ' +
      'Videos go up as they are, so export a web version first: MP4, 1080p, under ' + d.limits.video_max_text + '. A video\'s location data is not removed. ' +
      'New uploads are hidden until you show them.' }));
    kids.push(h('ul', { class: 'md-queue', 'data-bind': 'media-queue', 'aria-live': 'polite' }));
    return h('section', { class: 'md-up lk-panel' }, kids);
  }

  // ---- the Media tab's places: the reel and drone slots, the home strip and the gallery
  // Step 34: the reel and the drone recap as media cards with their slot's name, an empty slot a dashed well; the home
  // strip as four numbered slots; the gallery as rows; Up, Down, Take off and Clear as small Clear glass.
  function upDown(list, ids, m, i, count, cls) {
    var k = list + ':' + m.id;
    return h('span', { class: 'md-mini-acts' }, [
      h('button', { type: 'button', class: cls, disabled: i === 0 || !!md.busy[k + ':up'], 'aria-label': 'Move ' + itemName(m) + ' up', text: 'Up',
        onclick: function () { var to = moved(ids, m.id, -1); if (to) place(list, to, k + ':up', 'Moved up.'); } }),
      h('button', { type: 'button', class: cls, disabled: i === count - 1 || !!md.busy[k + ':down'], 'aria-label': 'Move ' + itemName(m) + ' down', text: 'Down',
        onclick: function () { var to = moved(ids, m.id, 1); if (to) place(list, to, k + ':down', 'Moved down.'); } }),
      h('button', { type: 'button', class: cls, disabled: !!md.busy[k + ':out'], 'aria-label': 'Take off: ' + itemName(m), text: 'Take off',
        onclick: function () { place(list, ids.filter(function (x) { return x !== m.id; }), k + ':out', 'Taken off. It stays in the list below.'); } })
    ]);
  }
  function placeErr(list) {
    var err = Object.keys(md.err).filter(function (x) { return x.indexOf(list + ':') === 0; }).map(function (x) { return md.err[x]; })[0];
    return err ? h('p', { class: 'msg-err', role: 'alert', text: err }) : null;
  }
  function slotsBox(d) {
    var slot = function (feature, title, empty) {
      var id = d.places[feature], m = id ? byId(d, id) : null;
      return h('div', { class: 'md-feat lk-card' + (m ? ' lk-raised' : ' md-empty') }, [
        h('div', { class: m ? 'lk-media md-feat-m' : 'lk-well lk-dash md-feat-m' }, [m ? thumbOf(m, 'md-feat-img') : null, h('h3', { class: 'lk-caption md-feat-cap', text: title })]),
        h('div', { class: 'md-feat-b' }, m ? [
          h('p', { class: 'md-feat-name', text: itemName(m) + (m.visible ? '' : ' (hidden: not on the site)') }),
          h('button', { type: 'button', class: 'lk-btn lk-clear lk-32', disabled: !!md.busy[feature + ':clear'], text: 'Clear', onclick: function () {
            mrun(feature + ':clear', function () { return A.mediaFeature(m.id, null); }, function (r) { applyItem(r.media); applyPlaces(r.places); return 'Cleared.'; });
          } })
        ] : [h('p', { class: 'hint', text: empty })])
      ]);
    };
    return h('section', { class: 'md-slots lk-panel' }, [
      h('h2', { text: 'Reel and drone recap' }),
      h('div', { class: 'md-feats' }, [
        slot('reel', 'The reel', 'None chosen: the site plays the promo reel that came with it. Pick a video below with "Use as the reel".'),
        slot('drone', 'Drone recap', 'None chosen: the site keeps its "Drone footage slot" line. Pick a video below with "Use as the drone recap".')
      ]),
      placeErr('reel') || placeErr('drone')
    ]);
  }
  var HOME_SLOTS = 4;
  function homeBox(d) {
    var ids = d.places.home;
    var items = ids.map(function (id) { return byId(d, id); }).filter(Boolean);
    var slots = [];
    for (var i = 0; i < HOME_SLOTS; i++) {
      var m = items[i];
      slots.push(m ? h('li', { class: 'md-strip-s lk-card lk-raised' + (m.visible ? '' : ' hidden-item') }, [
        h('div', { class: 'lk-media md-strip-m' }, [thumbOf(m, 'md-strip-img'), h('span', { class: 'lk-tag lk-card-n', 'aria-hidden': 'true', text: String(i + 1) })]),
        h('div', { class: 'md-strip-b' }, [h('p', { class: 'md-strip-name', text: itemName(m) + (m.visible ? '' : ' (hidden)') }), upDown('home', ids, m, i, items.length, 'lk-btn lk-clear lk-32')])
      ]) : h('li', { class: 'md-strip-s lk-card md-empty' }, [
        h('div', { class: 'lk-well lk-dash md-strip-m' }, [h('span', { class: 'lk-tag lk-card-n', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { class: 'md-empty-w', text: 'Empty' })])
      ]));
    }
    return h('section', { class: 'md-places md-home lk-panel' }, [
      h('h2', { text: 'Home strip' }),
      h('p', { class: 'hint', text: 'Four photos under "Records to beat" on the home page, left to right.' }),
      items.length ? null : h('p', { class: 'hint', text: 'No photos on the home strip: it shows nothing. Pick photos below with "Put on the home strip".' }),
      h('ol', { class: 'md-strip' }, slots),
      placeErr('home')
    ]);
  }
  function galleryBox(d) {
    var ids = d.places.gallery;
    var items = ids.map(function (id) { return byId(d, id); }).filter(Boolean);
    return h('section', { class: 'md-places md-gal lk-panel' }, [
      h('h2', { text: 'Gallery' }),
      h('p', { class: 'hint', text: 'The gallery page, grouped by event and in this order within each.' }),
      items.length ? h('ol', { class: 'md-order' }, items.map(function (m, i) {
        return h('li', { class: 'md-row' + (m.visible ? '' : ' hidden-item') }, [
          thumbOf(m, 'md-mini-img'),
          h('span', { class: 'md-row-name', text: itemName(m) + (isFlyer(m) ? ' (a flyer: the gallery leaves it out)' : m.visible ? '' : ' (hidden)') }),
          upDown('gallery', ids, m, i, items.length, 'lk-btn lk-clear lk-32')
        ]);
      })) : h('p', { class: 'hint', text: 'The gallery is empty. Add photos and videos below with "Add to the gallery".' }),
      placeErr('gallery')
    ]);
  }
  function unfinishedBox(d) {
    if (!d.unfinished) return null;
    return h('section', { class: 'md-unf lk-panel' }, [
      h('h2', { text: 'Unfinished uploads' }),
      h('p', { text: plural(d.unfinished, 'upload was', 'uploads were') + ' started more than 24 hours ago and never finished. ' + (d.unfinished === 1 ? 'It is' : 'They are') + ' not on the site.' }),
      isOwner() ? h('button', { type: 'button', class: 'lk-btn lk-cut lk-40', disabled: !!md.busy.clear, text: 'Clear unfinished uploads', onclick: function () {
        ask({ title: 'Delete every unfinished upload?', text: 'Its files in the photo store are deleted too.', yes: 'Delete', from: this }, function () {
          mrun('clear', function () { return A.mediaClear(); }, function (r) { return r.cleared ? plural(r.cleared, 'unfinished upload', 'unfinished uploads') + ' cleared.' : 'Nothing to clear.'; });
        });
      } }) : h('p', { class: 'hint', text: 'An owner can clear them.' }),
      md.err.clear ? h('p', { class: 'msg-err', role: 'alert', text: md.err.clear }) : null
    ]);
  }
  // Step 34: the filter as filter chips with their counts: everything, hidden only, not on an event, and each event
  // that has photos or videos (or is chosen).
  function filterBox(d) {
    var count = function (f) { return filtered(d, f).length; };
    var chip = function (value, words) {
      return h('button', { type: 'button', 'aria-pressed': md.filter === value ? 'true' : 'false', 'data-k': 'md:filter:' + value, onclick: function () {
        if (md.filter === value) return;
        md.filter = value;
        drawMedia();
        var b = $('[data-k="md:filter:' + value + '"]', mediaHost() || document);
        if (b) b.focus();
      } }, [h('span', { text: words }), ' ', h('b', { 'aria-hidden': 'true', text: String(count(value)) })]);
    };
    var chips = [chip('', 'Everything'), chip(':hidden', 'Hidden'), chip(':none', 'Not on an event')];
    d.events.forEach(function (e) {
      if (md.filter === e.slug || d.items.some(function (m) { return m.event === e.slug; })) chips.push(chip(e.slug, (e.name || e.slug) + (e.event_date ? ' · ' + day(e.event_date) : '')));
    });
    return h('div', { class: 'lk-filters md-filter', role: 'group', 'aria-label': 'Show' }, chips);
  }
  function filtered(d, f) {
    if (f === undefined) f = md.filter;
    return d.items.filter(function (m) {
      if (!f) return true;
      if (f === ':hidden') return !m.visible;
      if (f === ':none') return !m.event;
      return m.event === f;
    });
  }

  function drawMedia() {
    var host = mediaHost();
    if (!host || !onMediaScreen()) return;
    var d = md.data;
    if (!d) {
      if (!$('[data-bind="media-loading"]', host)) { host.textContent = ''; host.appendChild(h('p', { class: 'hint', 'data-bind': 'media-loading', text: 'Loading photos and videos…' })); }
      return;
    }
    var keep = keepPlace(host, 'data-mid');
    host.textContent = '';
    var back = md.scope === null && window.SCEDITOR ? window.SCEDITOR.backLink() : null;
    if (back) host.appendChild(h('p', { class: 'md-back' }, [h('a', { href: back, class: 'lk-btn lk-clear', text: 'Back to Editor Mode' })]));
    host.appendChild(meterBox(d.storage));
    if (md.scope) {
      host.appendChild(flyersBox(d));
      var perm = permissionBox(d.permission);
      if (perm) host.appendChild(perm);
    }
    host.appendChild(placed(uploadBox(d), 'upload'));
    var order = md.scope ? eventOrder(d).filter(function (m) { return !isFlyer(m); }) : [];
    var list;
    if (md.scope === null) {
      host.appendChild(placed(slotsBox(d), 'reel drone'));
      host.appendChild(placed(homeBox(d), 'home'));
      host.appendChild(placed(galleryBox(d), 'gallery'));
      var unf = unfinishedBox(d);
      if (unf) host.appendChild(placed(unf, 'unfinished')); // #media/unfinished, from Today
      host.appendChild(h('h2', { class: 'md-all-h', text: 'Every photo and video' }));
      host.appendChild(filterBox(d));
      list = filtered(d);
    } else {
      host.appendChild(h('h2', { class: 'md-all-h', text: 'On this event' }));
      host.appendChild(h('p', { class: 'hint', text: 'In the order the event\'s page shows them. The first video is its recap video. Hidden ones keep their place.' }));
      // the event's order first, then uploads still on their way
      list = order.concat(d.items.filter(function (m) { return order.indexOf(m) < 0 && !isFlyer(m); }));
    }
    if (!list.length) host.appendChild(h('p', { class: 'hint', text: md.scope === null && md.filter ? 'Nothing matches.' : 'No photos or videos yet.' }));
    else host.appendChild(h('ul', { class: 'md-list' }, list.map(function (m) { return itemCard(m, d, order.indexOf(m), order); })));
    host.appendChild(h('p', { class: 'hint' + (md.stale ? ' stale' : ''), 'data-bind': 'media-updated' }));
    writeMediaUpdated();
    drawUploads();
    putBack(host, 'data-mid', keep);
    // Opened at a place from Editor Mode: that box is brought into view once.
    if (md.place && md.scope === null) {
      var at = $all('[data-place]', host).filter(function (el) { return el.getAttribute('data-place').split(' ').indexOf(md.place) >= 0; })[0];
      md.place = null;
      if (at) at.scrollIntoView({ block: 'start' });
    }
  }
  function placed(el, names) { el.setAttribute('data-place', names); return el; }

  // ---- the upload queue
  // flyer (step 40): once its file is confirmed, it joins its event's flyers.
  var STEP_WORD = { waiting: 'Waiting', preparing: 'Getting it ready', starting: 'Starting', sending: 'Sending', checking: 'Checking', placing: 'Adding it to the flyers' };
  function enqueue(files, scope, limits, flyer) {
    files.forEach(function (f) {
      uploads.push({ key: A.newId(), file: f, name: f.name || 'file', flyer: !!flyer, scope: scope, limits: limits, state: 'waiting', sent: 0, total: f.size || 0,
        message: null, retry: false, requestId: A.newId(), prepared: null, preview: null, mediaId: null });
    });
    drawUploads();
    pump();
  }
  function pump() {
    if (uploading || !state.me) return;
    var u = uploads.filter(function (x) { return x.state === 'waiting'; })[0];
    if (!u) return;
    uploading = u;
    runUpload(u).then(function () {
      uploading = null;
      drawUploads();
      pump();
    });
  }
  function upFail(u, message, retry) {
    u.state = 'failed';
    u.message = message;
    u.retry = retry;
    drawUploads();
    return null;
  }
  function upFailRes(u, res) {
    if (handled(res)) return upFail(u, 'Stopped: sign in again, then press Try again.', true);
    if (res.status === 0) return upFail(u, 'The portal could not be reached. Nothing is lost: press Try again.', true);
    var e = A.errorOf(res);
    return upFail(u, e.message || 'Something went wrong.', res.status !== 400);
  }
  function runUpload(u) {
    if (!state.me) return Promise.resolve();
    // Step 20: the screens' files load on demand, and after a failed load media.js may run after this file did.
    M = M || window.SCMEDIA;
    u.state = 'preparing';
    u.message = null;
    drawUploads();
    var max = u.limits ? u.limits.video_max_bytes : 100 * 1000 * 1000;
    var ready = u.prepared ? Promise.resolve(u.prepared) : M.prepare(u.file, max);
    return ready.then(function (p) {
      if (u.flyer && p.kind !== 'photo') return upFail(u, 'A flyer is a picture, not a video. Pick a photo or a screenshot of it.', false);
      u.prepared = p;
      if (!u.preview && window.URL && URL.createObjectURL) u.preview = URL.createObjectURL(p.thumb);
      u.total = p.file.size + p.thumb.size;
      u.sent = 0;
      u.state = 'starting';
      drawUploads();
      return A.mediaUpload({ request_id: u.requestId, event: u.scope || null, kind: p.kind, width: p.width, height: p.height,
        duration: p.kind === 'video' ? p.duration : undefined,
        files: [{ role: 'file', type: p.type, size: p.file.size }, { role: 'thumb', type: 'image/jpeg', size: p.thumb.size }] })
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.media) return upFailRes(u, res);
          u.mediaId = res.data.media.id;
          if (res.data.media.status === 'ready') return upDone(u);
          return sendFiles(u, res.data.uploads);
        });
    }, function (err) { return upFail(u, (err && err.message) || M.UNREADABLE, !!(err && err.retry)); });
  }
  function sendFiles(u, list) {
    u.state = 'sending';
    var base = 0;
    var chain = Promise.resolve(true);
    list.forEach(function (up) {
      chain = chain.then(function (ok) {
        if (!ok || !state.me) return false;
        var blob = up.role === 'file' ? u.prepared.file : u.prepared.thumb, start = base;
        base += blob.size;
        return M.put(up.url, blob, up.type, function (n) { u.sent = start + n; drawUploads(); }).then(function (r) {
          if (r.ok) return true;
          upFail(u, 'The file could not be sent to the photo store' + (r.status ? ' (it answered ' + r.status + ')' : '') + '. Press Try again.', true);
          return false;
        });
      });
    });
    return chain.then(function (ok) {
      if (!ok || !state.me) return null;
      u.state = 'checking';
      u.sent = u.total;
      drawUploads();
      return A.mediaConfirm(u.mediaId).then(function (res) {
        if (!res.ok || !res.data) return upFailRes(u, res);
        return upDone(u);
      });
    });
  }
  // Its event's flyers as they are now, with this one after them. The file is safe either way: if it cannot join, it
  // stays on the event as a photo, and says so.
  function placeFlyer(u) {
    u.state = 'placing';
    drawUploads();
    var stays = ' The picture is with the photos on this event, hidden.';
    return A.media(u.scope).then(function (res) {
      if (!res.ok || !res.data) return res;
      var list = res.data.items.filter(isFlyer).sort(function (a, b) { return a.flyer_position - b.flyer_position; });
      if (list.some(function (m) { return m.id === u.mediaId; })) return res;
      if (list.length >= FLYERS_MAX) return { ok: false, status: 409, data: { error: { code: 'flyers_full', message: 'This event has three flyers already.' } } };
      return A.mediaPlace('flyers', u.scope, idsOf(list).concat(u.mediaId));
    }).then(function (res) {
      if (res.ok) return upDone(u, true);
      upFailRes(u, res);
      if (state.me && res.status !== 0) u.message += stays;
      if (onMediaScreen()) loadMedia(false);
      return null;
    });
  }
  function upDone(u, placed) {
    if (u.flyer && !placed) return placeFlyer(u);
    uploads = uploads.filter(function (x) { return x !== u; });
    if (u.preview && window.URL) URL.revokeObjectURL(u.preview);
    note(u.name + ' is uploaded. ' + (u.prepared && u.prepared.note ? u.prepared.note + ' ' : '') + (u.flyer ? 'Write what it says, then show it on the site.' : 'It stays hidden until you show it on the site.'));
    if (onMediaScreen()) loadMedia(false);
    return null;
  }
  // On an event's Photos part a flyer on its way shows in the Flyers, the rest under Add photos and videos.
  function drawUploads() {
    var host = mediaHost();
    if (!host || !onMediaScreen()) return;
    var mine = uploads.filter(function (u) { return md.scope === null || u.scope === md.scope; });
    var fly = $('[data-bind="flyer-queue"]', host);
    drawQueue($('[data-bind="media-queue"]', host), mine.filter(function (u) { return !fly || !u.flyer; }));
    drawQueue(fly, mine.filter(function (u) { return u.flyer; }));
  }
  function drawQueue(box, list) {
    if (!box) return;
    box.textContent = '';
    list.forEach(function (u) {
      var pct = u.total ? Math.min(100, Math.floor(u.sent / u.total * 100)) : 0;
      var bar = h('span');
      bar.style.width = pct + '%';
      var acts = [];
      if (u.state === 'failed' && u.retry) acts.push(h('button', { type: 'button', class: 'lk-btn lk-ledge lk-40', text: 'Try again', onclick: function () { u.state = 'waiting'; drawUploads(); pump(); } }));
      if (u.state === 'failed' || u.state === 'waiting') {
        acts.push(h('button', { type: 'button', class: 'lk-btn lk-cut lk-40', text: 'Remove', onclick: function () {
          uploads = uploads.filter(function (x) { return x !== u; });
          if (u.preview && window.URL) URL.revokeObjectURL(u.preview);
          drawUploads();
        } }));
      }
      box.appendChild(h('li', { class: 'md-q' + (u.state === 'failed' ? ' failed' : '') }, [
        u.preview ? h('img', { src: u.preview, alt: '', class: 'md-mini-img' }) : h('div', { class: 'md-ph md-mini-img', 'aria-hidden': 'true' }),
        h('div', null, [
          h('p', { class: 'md-q-name', text: u.name }),
          u.state === 'failed' ? h('p', { class: 'msg-err', role: 'alert', text: u.message })
            : h('p', { class: 'hint', text: STEP_WORD[u.state] + (u.state === 'sending' ? ' · ' + pct + '%' : '') + (u.scope ? '' : ' · not on an event') }),
          // a video that goes up with a plain dark poster says why
          u.prepared && u.prepared.note ? h('p', { class: 'hint', text: u.prepared.note }) : null,
          u.state === 'sending' || u.state === 'checking' ? h('div', { class: 'lk-bar lk-tide md-q-bar', 'aria-hidden': 'true' }, [bar]) : null,
          acts.length ? h('div', { class: 'md-acts' }, acts) : null
        ])
      ]));
    });
  }
  window.addEventListener('beforeunload', function (e) {
    if (!uploading) return;
    e.preventDefault();
    e.returnValue = '';
  });
  function clearMedia() {
    stopMediaTimer();
    P.share('md', freshMedia(undefined));
    mdrafts = {};
    uploads.forEach(function (u) { if (u.preview && window.URL) URL.revokeObjectURL(u.preview); });
    uploads = [];
    ['media', 'photos'].forEach(function (n) { bound(n).forEach(function (el) { el.textContent = ''; }); });
  }

  P.add({ openMedia: openMedia, stopMediaTimer: stopMediaTimer, loadMedia: loadMedia, clearMedia: clearMedia });
})();
