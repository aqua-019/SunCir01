/* SCADMIN: every call the team portal makes to /api/admin, one small function per route, so any markup can reuse
   them. A classic script with no imports and no keys: the session lives in HttpOnly cookies the page cannot read.

   Each call answers { ok, status, data } and never throws. status 0 means the server could not be reached.
   data.error is { code, message, field } on a refusal.

   Two answers are handled here for every call:
     401 signed_out                 Before giving up, GET me is tried once: if another request has just renewed the
                                    session, the call is sent again. Otherwise the onSignedOut handler runs.
     403 password_change_required   The onPasswordChange handler runs. */
(function () {
  'use strict';
  var TIMEOUT_MS = 20000;
  // A batch of emails may take up to about 30 seconds on the server (its limit is 60): its calls wait longer.
  var BATCH_TIMEOUT_MS = 58000;
  var handlers = { signedOut: function () {}, passwordChange: function () {} };

  // Every call goes through SCAPI.send (/api.js, loaded first): one timeout, one answer for no answer and for an answer
  // that is not JSON, and a GET tried once more after a second when it gets no answer, a 502, 503 or 504.
  // file: true for a download. A successful answer that is not JSON then comes back as { file: { blob, name } }.
  // wait: how long to wait for the answer, in milliseconds (TIMEOUT_MS unless given).
  // headers: a header of the call's own, as search's words go (never in the address).
  function send(method, route, body, file, wait, headers) {
    return window.SCAPI.send(method, '/api/admin/' + route, { body: body, read: file ? 'file' : 'json', wait: wait || TIMEOUT_MS, headers: headers });
  }

  function codeOf(res) { return res && res.data && res.data.error ? res.data.error.code : null; }

  function request(method, route, body, file, wait, headers) {
    return send(method, route, body, file, wait, headers).then(function (res) {
      if (res.status === 401 && codeOf(res) === 'signed_out' && route !== 'me' && route !== 'login') {
        return send('GET', 'me').then(function (again) {
          if (again.ok) return send(method, route, body, file, wait, headers).then(after);
          handlers.signedOut(res);
          return res;
        });
      }
      return after(res);
    });
    function after(res) {
      if (res.status === 401 && codeOf(res) === 'signed_out' && route !== 'login') handlers.signedOut(res);
      if (res.status === 403 && codeOf(res) === 'password_change_required') handlers.passwordChange(res);
      return res;
    }
  }

  /* POST login: { email, password }. Sets the cookies. Answers { me: { id, name, email, role, must_change_password } }. */
  function login(email, password) { return request('POST', 'login', { email: email, password: password }); }
  /* POST logout: ends this session at Supabase and clears the cookies. */
  function logout() { return request('POST', 'logout', {}); }
  /* GET me: { me: { id, name, email, role, must_change_password } }. */
  function me() { return request('GET', 'me'); }
  /* POST password: { current, new }. Answers { me } and renews the cookies; every other session is ended. */
  function changePassword(current, next) { return request('POST', 'password', { current: current, 'new': next }); }
  /* GET overview: { today, events: [...], new_messages, pass_emails_waiting, pass_emails: { waiting, test_addresses },
     email: { configured, team_inbox } }. */
  function overview() { return request('GET', 'overview'); }
  /* GET messages: { messages: [...], next, counts }. Pass next back as before for the following 50. filter (step 23):
     { kind, status }, each optional, filtered in the database; counts is { all, contact, privacy, booking, volunteer,
     claim }, each { total, new }, or null before migration 0013 (a filtered call then answers 503 filters_not_ready).
     From step 26 filter.mine asks for the messages handed to you and not done, and counts gains mine once migration
     0016 is in (before it, mine answers 503 not_ready). */
  function messages(before, filter) {
    var q = [];
    if (filter && filter.kind) q.push('kind=' + encodeURIComponent(filter.kind));
    if (filter && filter.status) q.push('status=' + encodeURIComponent(filter.status));
    if (filter && filter.mine) q.push('mine=1');
    if (before) q.push('before=' + encodeURIComponent(before));
    return request('GET', 'messages' + (q.length ? '?' + q.join('&') : ''));
  }
  /* GET today (step 23): { today, rows: [{ id, kind, ... }], next, unchecked: [codes], new_messages, email_on (owners) }.
     lib/admin/today.js says what each row holds. */
  function today() { return request('GET', 'today'); }
  /* GET timeline (owners, staff; step 48): { next, past }, what Events shows beside GET overview's rows. */
  function timeline() { return request('GET', 'timeline'); }
  /* GET search (step 23): { people, messages, events }, each { total, more, items }. The words go in the x-search
     header, never in the address, so no log keeps them. 503 search_not_ready before migration 0013. */
  function search(q) { return request('GET', 'search', null, false, null, { 'x-search': encodeURIComponent(q) }); }
  /* POST messages/status: { id, status } with status 'new', 'read' or 'done'. */
  function setMessageStatus(id, status) { return request('POST', 'messages/status', { id: id, status: status }); }
  /* GET staff (owners): { staff: [{ id, name, email, role, active, must_change_password, last_seen_at, you }] }. */
  function staff() { return request('GET', 'staff'); }
  /* POST staff (owners): { name, email, role }. Answers { staff, temporary_password, reactivated } once. */
  function addStaff(person) { return request('POST', 'staff', { name: person.name, email: person.email, role: person.role }); }
  /* POST staff/reset (owners): { id }. Answers { staff, temporary_password } once. */
  function resetStaff(id) { return request('POST', 'staff/reset', { id: id }); }
  /* POST staff/update (owners): { id, name, role, active }. Re-activating answers a temporary_password once. */
  function updateStaff(person) {
    return request('POST', 'staff/update', { id: person.id, name: person.name, role: person.role, active: person.active });
  }

  /* GET event: { today, event, totals, email: { configured }, registrations: [{ id, pass_code, signed_up_at, contact_email,
     contact_phone, news_opt_in, photo_permission, privacy_note, waiver_name, total_cents, payment_status, payment_method,
     payment_note, paid_at, paid_by, pass_email, people: [{ id, name, division, checked_in_at, checked_in_by }] }] }.
     pass_email is { status, reason, at, last_sent_at, sent_to_current }, or null when none was ever tried. */
  function eventDetail(slug) { return request('GET', 'event?slug=' + encodeURIComponent(slug)); }
  /* POST checkin: everyone on the sign-up when entrantIds is null, else those people. checkedIn false undoes it.
     Every change below answers { changed, registration, totals }: the sign-up as saved, and the event's numbers. */
  function checkin(registrationId, entrantIds, checkedIn) {
    var body = { registration_id: registrationId, checked_in: checkedIn };
    if (entrantIds) body.entrant_ids = entrantIds;
    return request('POST', 'checkin', body);
  }
  /* POST payment: status 'paid' (with method cash, card, paypal, venmo, zelle, bitcoin or other, and an optional note),
     'unpaid', or for owners 'comp' and 'refunded'. A sign-up paid online with PayPal is for owners only (403
     payment_online). The answer's registration carries its PayPal payments again as paypal. */
  function setPayment(registrationId, status, method, note) {
    return request('POST', 'payment', { registration_id: registrationId, status: status, method: method || null, note: note || null });
  }
  /* POST registration/update (owners): { contact_email, contact_phone, people: [{ id, name }] }. */
  function updateRegistration(registrationId, c) {
    return request('POST', 'registration/update', { registration_id: registrationId, contact_email: c.email, contact_phone: c.phone || '', people: c.people });
  }
  /* POST registration/remove (owners): paymentStatus is the status the owner saw; if it has changed, nothing is removed. */
  function removeRegistration(registrationId, reason, paymentStatus) {
    return request('POST', 'registration/remove', { registration_id: registrationId, reason: reason, payment_status: paymentStatus || null });
  }
  /* GET export (owners): the entrants as CSV. Answers { ok, file: { blob, name } }, or a refusal like any other call. */
  function exportCsv(slug) { return request('GET', 'export?event=' + encodeURIComponent(slug), null, true); }
  /* GET waiver (owners, staff, step 15): the waiver a sign-up accepted, word for word: { waiver: { id, title, text, full,
     first_used_at } }. */
  function waiver(id) { return request('GET', 'waiver?id=' + encodeURIComponent(id)); }

  /* Email (owners, except resendPass). m is the composer's message: { event, audience, registration_ids, subject, body,
     include_pass }. While email is off, everything that would send answers 409 email_off and saves nothing. */
  function message(m) {
    return { event: m.event, audience: m.audience, registration_ids: m.audience === 'selected' ? m.registration_ids : undefined,
      subject: m.subject, body: m.body, include_pass: !!m.include_pass };
  }
  function withFields(m, more) {
    var b = message(m);
    Object.keys(more).forEach(function (k) { b[k] = more[k]; });
    return b;
  }
  /* GET emails: { emails, next, unfinished, email }. kind '' for all; pass next back as before for the following 50. */
  function emails(kind, before) {
    var q = [];
    if (kind) q.push('kind=' + encodeURIComponent(kind));
    if (before) q.push('before=' + encodeURIComponent(before));
    return request('GET', 'emails' + (q.length ? '?' + q.join('&') : ''));
  }
  /* GET email: { email: { ...the row, body, recipients: [{ email, status, reason, at, final, ... }] } }. */
  function email(id) { return request('GET', 'email?id=' + encodeURIComponent(id)); }
  /* POST email/preview: { emails, signups, left_out, preview: { to, subject, text }, test_to, email, daily }. Saves nothing. */
  function emailPreview(m) { return request('POST', 'email/preview', message(m)); }
  /* POST email/test: the message to the signed-in owner's own address only, "Test:" before the subject. */
  function emailTest(m, requestId) { return request('POST', 'email/test', withFields(m, { request_id: requestId }), false, BATCH_TIMEOUT_MS); }
  /* POST email/send: saves the message and queues its emails if the number is still expectedCount. Sends nothing. */
  function emailSend(m, requestId, expectedCount) {
    return request('POST', 'email/send', withFields(m, { request_id: requestId, expected_count: expectedCount }));
  }
  /* POST email/continue: sends the next batch. { batch, email, left, busy_elsewhere }. */
  function emailContinue(id) { return request('POST', 'email/continue', { id: id }, false, BATCH_TIMEOUT_MS); }
  /* POST email/stop: everyone still queued is marked not sent. */
  function emailStop(id) { return request('POST', 'email/stop', { id: id }); }
  /* POST email/retry: failed emails that can work go back in the queue; then continue sends them. */
  function emailRetry(id) { return request('POST', 'email/retry', { id: id }); }
  /* POST passes/send: the next batch of waiting pass emails. after is the last answer's after. { batch, after, left, pass_emails }. */
  function sendPasses(event, after) { return request('POST', 'passes/send', { event: event || undefined, after: after || undefined }, false, BATCH_TIMEOUT_MS); }
  /* POST pass/resend (owners and staff): emails one sign-up its pass again. A new requestId for every press. */
  function resendPass(registrationId, requestId) {
    return request('POST', 'pass/resend', { registration_id: registrationId, request_id: requestId }, false, BATCH_TIMEOUT_MS);
  }

  /* POST payments/resolve (owners): a flagged payment has been dealt with. service: 'bitcoin', or none for PayPal's. { changed, payment_flags }. */
  function resolvePayment(paymentId, service) { return request('POST', 'payments/resolve', { id: paymentId, service: service }); }

  /* Events (owners). fields: name, event_date, checkin_time, start_time, sunset_time, venue, address, city, kind,
     fee_adult_cents, fee_youth_cents, capacity, host_fee_cents, host_up_to, challenges, schedule. A new event is a
     draft. createEvent answers { event }; 409 slug_taken when the slug is in use. */
  function createEvent(slug, fields) {
    var body = { slug: slug };
    Object.keys(fields || {}).forEach(function (k) { body[k] = fields[k]; });
    return request('POST', 'event/create', body);
  }
  /* POST event/update: only the fields that changed, and the updated_at the screen loaded. Answers { changed, fields,
     event, warnings }. If someone else saved the event since, nothing is saved: 409 changed_elsewhere with the event
     as it is now in data.event. */
  function updateEvent(slug, updatedAt, changed) {
    var body = { slug: slug, updated_at: updatedAt };
    Object.keys(changed || {}).forEach(function (k) { body[k] = changed[k]; });
    return request('POST', 'event/update', body);
  }
  /* POST event/delete: a draft with no sign-ups, messages, emails or results. 409 in_use otherwise. */
  function deleteEvent(slug) { return request('POST', 'event/delete', { slug: slug }); }

  /* Results (owners and staff). GET results: { today, event: { slug, name, event_date, status, challenges, published,
     published_at, published_by, can_enter }, results: { <challenge>: [{ id, name, value, shown, place, points, ... }] },
     claims: [...], records: [...], suggestions: [...] }. Every change answers the same screen again as results. */
  function results(slug) { return request('GET', 'results?event=' + encodeURIComponent(slug)); }
  /* POST results/save: no id adds one (requestId makes a second press harmless); with id it changes that result. An
     empty name saves it unclaimed. */
  function saveResult(r) {
    return request('POST', 'results/save', { event: r.event, challenge: r.challenge, id: r.id || undefined, name: r.name || '',
      value: r.value, request_id: r.id ? undefined : r.request_id });
  }
  /* POST results/remove: { id }. Its open claims are closed and a record set from it keeps its values. */
  function removeResult(id) { return request('POST', 'results/remove', { id: id }); }
  /* POST results/publish: published true puts the event's results on the site; false (owners only) takes them down. */
  function publishResults(slug, published) { return request('POST', 'results/publish', { event: slug, published: !!published }); }
  /* POST results/episode (step 41): the winners' episode, { title, url }, or null to take it away. The event's episode in
     what it answers is the one saved: the link without its tracking part. Before 0019: 503 episodes_not_ready. */
  function saveEpisode(slug, episode) { return request('POST', 'results/episode', { event: slug, episode: episode }); }
  /* POST record/set: { result_id } makes a result the record (it must beat the one there); { challenge, name, value,
     date } sets one by hand (owners). Answers { changed, records }. */
  function setRecord(r) { return request('POST', 'record/set', r); }
  /* POST claims/assign: names the claimed result, marks the claim and every other open claim on it done. */
  function assignClaim(messageId) { return request('POST', 'claims/assign', { id: messageId }); }
  /* POST claims/dismiss: marks the claim done and changes nothing else. */
  function dismissClaim(messageId) { return request('POST', 'claims/dismiss', { id: messageId }); }

  /* Photos and videos (owners and staff). GET media: without a slug the Media tab, with one the event's Photos part:
     { event, items: [...], places: { home, gallery, reel, drone }, storage: { text, warn, full, ... }, unfinished, events,
     permission, media: { configured }, limits: { video_max_bytes, video_max_text } }. */
  function media(slug) { return request('GET', 'media' + (slug ? '?event=' + encodeURIComponent(slug) : '')); }
  /* POST media/upload: { request_id, event, kind, width, height, duration, files: [{ role, type, size }] }. Makes the
     item (hidden, not finished) and answers { media, uploads: [{ role, url, type, size, valid_until }] }: one address
     per file to PUT it to. The same request_id answers the same item again, with fresh addresses. */
  function mediaUpload(body) { return request('POST', 'media/upload', body); }
  /* POST media/confirm: { id }. The server checks both files arrived, then the item is ready (hidden). */
  function mediaConfirm(id) { return request('POST', 'media/confirm', { id: id }); }
  /* POST media/update: { id, ...any of caption, alt, note, date_label, credit, focus, visible, event }. */
  function mediaUpdate(id, fields) {
    var body = { id: id };
    Object.keys(fields || {}).forEach(function (k) { body[k] = fields[k]; });
    return request('POST', 'media/update', body);
  }
  /* POST media/place: { list: 'event' | 'gallery' | 'home' | 'flyers', event, ids } in their new order. */
  function mediaPlace(list, slug, ids) { return request('POST', 'media/place', { list: list, event: list === 'event' || list === 'flyers' ? slug : undefined, ids: ids }); }
  /* POST media/feature: { id, feature: 'reel' | 'drone' | null }. */
  function mediaFeature(id, feature) { return request('POST', 'media/feature', { id: id, feature: feature || null }); }
  /* POST media/delete: { id }. The files go from the store first, then the item. */
  function mediaDelete(id) { return request('POST', 'media/delete', { id: id }); }
  /* POST media/clear (owners): every upload started more than 24 hours ago and never finished. */
  function mediaClear() { return request('POST', 'media/clear', {}); }

  /* The site document and Editor Mode (owners and staff). GET site: { draft, published, versions, spec, default,
     publish_here }; each version { id, number, status, note, updated_at, updated_by, published_at, published_by,
     changed_keys, doc (the draft and the published version only) }. */
  function site() { return request('GET', 'site'); }
  /* POST site/draft: the whole document, with the draft's updated_at as loaded (null when there was none). 409
     changed_elsewhere with the draft as it is now; 400 invalid_document with every error. */
  function siteDraft(doc, updatedAt, note) { return request('POST', 'site/draft', { doc: doc, updated_at: updatedAt || null, note: note || null }); }
  function sitePublish(id, updatedAt) { return request('POST', 'site/publish', { id: id, updated_at: updatedAt }); }
  function siteDiscard(id, updatedAt) { return request('POST', 'site/discard', { id: id, updated_at: updatedAt }); }
  function siteRestore(id) { return request('POST', 'site/restore', { id: id }); }
  /* POST site/preview-link: { id, kind: 'frame' | 'share', page: 'home' | 'gallery' | 'pay' }: { url, expires_at }. */
  function sitePreviewLink(id, kind, page) { return request('POST', 'site/preview-link', { id: id, kind: kind, page: page || 'home' }); }
  /* GET site/media: the ready photos for the share picture, and what the site's photo places show. */
  function siteMedia() { return request('GET', 'site/media'); }
  /* GET site/state (step 16): who saved the draft and who published last, with no documents: { draft, published,
     discarded }. Editor Mode asks every 30 seconds, to tell what changed on another phone or tab. */
  function siteState() { return request('GET', 'site/state'); }
  /* POST site/check-links (step 16): { urls } (1 to 40 https addresses): { results: [{ url, state, status }] }. The
     server takes up to 20 seconds; the call waits a little longer. */
  function siteCheckLinks(urls) { return request('POST', 'site/check-links', { urls: urls }, false, 30000); }

  /* GET walkup?event= (step 24, the door screen): { ready, today, event: { slug, name, status, kind, event_date,
     fee_adult_cents, fee_youth_cents, capacity }, site_version, questions, waiver: { sha256, title, text, full },
     consent: { the public sign-up's words for the news box and the waiver step } }. ready is false until migration 0014. */
  function walkUpForm(slug) { return request('GET', 'walkup?event=' + encodeURIComponent(slug)); }
  /* POST walkup: what the public sign-up sends (request_id, event, site_version, people, email, phone, news_opt_in,
     answers, waiver_agreed, guardian_confirmed, waiver_name, photo_permission), with paid (a method, or null: pays
     later) and check_in. Answers { ok, replayed, pass_code, registration, totals, email: 'sent' | 'skipped' | 'failed' }.
     503 walkups_not_ready until migration 0014; 409 event_full when the people do not fit. */
  function addWalkUp(body) { return request('POST', 'walkup', body); }
  /* GET pass?code=: the event a pass code is for, { event: { slug, name, event_date } }; 404 when no sign-up has it. */
  function passEvent(code) { return request('GET', 'pass?code=' + encodeURIComponent(code)); }
  /* Step 25: an event's waitlist (owners and staff). GET waitlist: { today, event, counts: { entries, waiting, offered,
     signed_up, people_waiting, capacity, going, spots_free }, entries: [{ id, joined_at, name, email, phone, adults,
     youth, people, state, offers, offered_at, offered_by, signed_up_at, pass_code, offer_email }], email: { configured } }.
     503 waitlist_not_ready until migration 0015 is applied. */
  function waitlist(slug) { return request('GET', 'waitlist?event=' + encodeURIComponent(slug)); }
  /* POST waitlist/offer: { event, ids } (1 to 20). Marks each offered and emails each the link to sign up. Answers
     { offered, skipped, emails: { sent, skipped, failed }, email, waitlist } (waitlist null when it could not be read). */
  function waitlistOffer(slug, ids) { return request('POST', 'waitlist/offer', { event: slug, ids: ids }, false, BATCH_TIMEOUT_MS); }
  /* POST waitlist/remove: { id }. { removed, counts }. POST waitlist/restore (Undo, within 10 minutes): { entry, counts }. */
  function waitlistRemove(id) { return request('POST', 'waitlist/remove', { id: id }); }
  function waitlistRestore(id) { return request('POST', 'waitlist/restore', { id: id }); }
  /* GET waitlist/export (owners): the waitlist as CSV, apart from the entrants'. { ok, file: { blob, name } }. */
  function waitlistExport(slug) { return request('GET', 'waitlist/export?event=' + encodeURIComponent(slug), null, true); }
  /* POST registration/note (owners and staff): the team's note on a sign-up, up to 500 characters; empty removes it.
     { changed, registration, totals }, as every change to a sign-up. 503 notes_not_ready until 0015 is applied. */
  function registrationNote(registrationId, text) { return request('POST', 'registration/note', { registration_id: registrationId, note: text }); }
  /* Step 26. POST message/reply: { id, request_id, subject, body }: one email to the message's address, kept in its
     thread. Answers { status, reason, message } (the message with its thread); 409 email_off with email off. */
  function replyMessage(id, requestId, subject, body) { return request('POST', 'message/reply', { id: id, request_id: requestId, subject: subject, body: body }); }
  /* POST message/assign: { id, to } with to a teammate's staff id, or null for Nobody. Answers { changed, message }. */
  function assignMessage(id, to) { return request('POST', 'message/assign', { id: id, to: to }); }
  /* POST message/stage: { id, stage, day, start, price }: a booking's stage; booked takes day (YYYY-MM-DD), start
     (HH:MM) and price in dollars (or ''). Answers { changed, message }. */
  function stageMessage(id, stage, day, start, price) { return request('POST', 'message/stage', { id: id, stage: stage, day: day || null, start: start || null, price: price || null }); }
  /* POST message/volunteer: { id, state } with state 'offered', 'confirmed' or 'not_needed'. Answers { changed, message }. */
  function volunteerState(id, state) { return request('POST', 'message/volunteer', { id: id, state: state }); }
  /* GET teammates: { team: [{ id, name, role }], me }: who a message can be handed to. */
  function teammates() { return request('GET', 'teammates'); }
  /* GET bookings: { upcoming, past, past_count }: booked requests, still to come soonest first, then past ones. */
  function bookings() { return request('GET', 'bookings'); }
  /* GET volunteers?event=: { event, roles: [{ id, name, need, gone, counts, offers }], counts, email }. */
  function volunteers(slug) { return request('GET', 'volunteers?event=' + encodeURIComponent(slug)); }

  /* A random request id (a UUID), so a repeated request is recognised and never acted on twice: the page's own (SCAPI). */
  var newId = window.SCAPI.newId;
  /* The error the server sent, { code, message, field }, or an empty object: the one errorOf (SCAPI). */
  var errorOf = window.SCAPI.errorOf;
  function onSignedOut(fn) { handlers.signedOut = fn; }
  function onPasswordChange(fn) { handlers.passwordChange = fn; }

  window.SCADMIN = {
    request: request, login: login, logout: logout, me: me, changePassword: changePassword, overview: overview,
    messages: messages, today: today, timeline: timeline, search: search, setMessageStatus: setMessageStatus, staff: staff, addStaff: addStaff, resetStaff: resetStaff,
    updateStaff: updateStaff, eventDetail: eventDetail, checkin: checkin, setPayment: setPayment,
    updateRegistration: updateRegistration, removeRegistration: removeRegistration, exportCsv: exportCsv, waiver: waiver,
    emails: emails, email: email, emailPreview: emailPreview, emailTest: emailTest, emailSend: emailSend,
    emailContinue: emailContinue, emailStop: emailStop, emailRetry: emailRetry, sendPasses: sendPasses, resendPass: resendPass,
    resolvePayment: resolvePayment, createEvent: createEvent, updateEvent: updateEvent, deleteEvent: deleteEvent,
    results: results, saveResult: saveResult, removeResult: removeResult, publishResults: publishResults, saveEpisode: saveEpisode, setRecord: setRecord,
    assignClaim: assignClaim, dismissClaim: dismissClaim,
    media: media, mediaUpload: mediaUpload, mediaConfirm: mediaConfirm, mediaUpdate: mediaUpdate, mediaPlace: mediaPlace,
    mediaFeature: mediaFeature, mediaDelete: mediaDelete, mediaClear: mediaClear,
    site: site, siteDraft: siteDraft, sitePublish: sitePublish, siteDiscard: siteDiscard,
    siteRestore: siteRestore, sitePreviewLink: sitePreviewLink, siteMedia: siteMedia, siteState: siteState, siteCheckLinks: siteCheckLinks,
    newId: newId, errorOf: errorOf, onSignedOut: onSignedOut, onPasswordChange: onPasswordChange,
    walkUpForm: walkUpForm, addWalkUp: addWalkUp, passEvent: passEvent,
    waitlist: waitlist, waitlistOffer: waitlistOffer, waitlistRemove: waitlistRemove, waitlistRestore: waitlistRestore,
    waitlistExport: waitlistExport, registrationNote: registrationNote,
    replyMessage: replyMessage, assignMessage: assignMessage, stageMessage: stageMessage, volunteerState: volunteerState,
    teammates: teammates, bookings: bookings, volunteers: volunteers
  };

  // ---------------------------------------------------------------- step 27: Numbers and Activity
  function numbersQuery(event, compare) {
    var q = [];
    if (event) q.push('event=' + encodeURIComponent(event));
    if (compare && compare.length) q.push('compare=' + compare.map(encodeURIComponent).join(','));
    return q.length ? '?' + q.join('&') : '';
  }
  /* GET numbers (owners, staff): { today, events, signups: { chosen, compare }, owner } and, for owners only, payments
     and returning. event: a slug, or none for the next event; compare: up to three past events' slugs. */
  function numbers(event, compare) { return request('GET', 'numbers' + numbersQuery(event, compare)); }
  /* GET numbers/export (owners): the same numbers as CSV, never a name. Answers { ok, file: { blob, name } }. */
  function numbersExport(event, compare) { return request('GET', 'numbers/export' + numbersQuery(event, compare), null, true); }
  /* GET activity (owners): { rows, next, staff, events }, 50 rows at a time, newest first. f: { before, staff, event,
     kind }, each optional; pass next back as before for the following 50. */
  function activity(f) {
    var q = [];
    ['before', 'staff', 'event', 'kind'].forEach(function (k) { if (f && f[k]) q.push(k + '=' + encodeURIComponent(f[k])); });
    return request('GET', 'activity' + (q.length ? '?' + q.join('&') : ''));
  }
  /* The payments record (owners, step 49). q: '?method=&event=&when=&before=' for the list, or '?unpaid=1' for who still
     owes; '/entry?id=' for one sign-up's receipt; '/export?…' with file for the CSV. */
  function payments(q, file) { return request('GET', 'payments' + q, null, file); }
  /* POST payments/refund (owners, step 50): through PayPal, all that is left of the payment or a part (cents, or null).
     refunded: what had gone back when they looked. ask: only how the one on its way stands. Answers { outcome: 'refunded',
     'part' or 'pending', amount_cents, refunded_cents, of_cents }. */
  function refund(id, refunded, cents, ask) {
    return request('POST', 'payments/refund', Object.assign({ id: id, refunded_cents: refunded }, cents == null ? {} : { amount_cents: cents }, ask ? { only_ask: true } : {}));
  }
  Object.assign(window.SCADMIN, { payments: payments, refund: refund, checkPayPal: function () { return request('POST', 'payments/check', {}); },
    /* Step 51. bitcoin/code { registration_id, make, have }: a sign-up's invoice, to show its code; bitcoin/check (owners). */
    bitcoin: function (what, body) { return request('POST', 'bitcoin/' + what, body); } });
  window.SCADMIN.numbers = numbers;
  window.SCADMIN.numbersExport = numbersExport;
  window.SCADMIN.activity = activity;
})();
