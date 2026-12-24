// The portal's database calls, through the shared secret-key client (lib/db.js). Server only.
//
// Simple reads use the query builder. Anything that changes the team, a message, a sign-up, an email, an event, a
// result, a record, a photo or video, or the audit log goes through one of the admin_ functions in
// supabase/migrations/0004_team_portal.sql to 0010_site.sql (and 0014_walk_ups.sql), so the rule check, the change and its audit row happen in one transaction. Every
// function throws the Supabase error on failure; a P0001 error carries a short code as its message (see dbCode) and
// sometimes a number, a field name or a list in its details (see dbDetail).

import { db } from '../db.js';
import { readFormVersion, versionExists } from '../form-store.js';
import { refundStore, bitcoinStore, bitcoinTeamStore } from '../pay/store.js';

const TIMEOUT_MS = 8000;
const STAFF_COLUMNS = 'id, user_id, email, display_name, role, active, must_change_password, last_seen_at, created_at';

// The code a database function raised, such as 'last_owner', or null for any other error.
export function dbCode(error) {
  return error && error.code === 'P0001' && typeof error.message === 'string' ? error.message : null;
}

// The DETAIL a database function raised with its code, such as the new number of emails for audience_changed.
export function dbDetail(error) {
  return error && typeof error.details === 'string' ? error.details : null;
}

const timeout = () => AbortSignal.timeout(TIMEOUT_MS);

async function rpc(name, args) {
  const { data, error } = await db().rpc(name, args).abortSignal(timeout());
  if (error) throw error;
  return data;
}

async function oneStaff(column, value) {
  const { data, error } = await db().from('staff').select(STAFF_COLUMNS).eq(column, value).maybeSingle().abortSignal(timeout());
  if (error) throw error;
  return data;
}

export function supabaseStore() {
  return {
    ...refundStore, // step 50: refunds sent from the portal
    ...bitcoinStore, // step 51: a code at the door
    ...bitcoinTeamStore,
    staffByUserId: (userId) => oneStaff('user_id', userId),
    staffById: (id) => oneStaff('id', id),
    staffByEmail: (email) => oneStaff('email', String(email).trim().toLowerCase()),

    async listStaff() {
      const { data, error } = await db()
        .from('staff')
        .select(STAFF_COLUMNS)
        .order('active', { ascending: false })
        .order('role', { ascending: true }) // 'owner' before 'staff'
        .order('display_name', { ascending: true })
        .abortSignal(timeout());
      if (error) throw error;
      return data || [];
    },

    seen: (staffId, force = false) => rpc('admin_seen', { p_staff_id: staffId, p_force: force }),

    audit: (staffId, action, targetType = null, targetId = null, details = {}) =>
      rpc('admin_audit', { p_staff_id: staffId, p_action: action, p_target_type: targetType, p_target_id: targetId, p_details: details }),

    overview: () => rpc('admin_overview', {}),

    listMessages: (beforeAt, beforeId, limit) =>
      rpc('admin_list_messages', { p_before_created_at: beforeAt, p_before_id: beforeId, p_limit: limit }),

    // Step 23 (0013): one page of messages of one kind or status, newest first, with every filter's counts:
    // { messages, counts: { all, contact, privacy, booking, volunteer, claim }, each { total, new } }.
    listMessagesFiltered: ({ kind, status, beforeAt, beforeId, limit }) =>
      rpc('admin_list_messages_filtered', {
        p_kind: kind ?? null, p_status: status ?? null, p_before_created_at: beforeAt ?? null, p_before_id: beforeId ?? null, p_limit: limit,
      }),

    // Step 23 (0013): the portal's search. { people, messages, events }, each { total, items }. Keeps nothing.
    search: (query, limit) => rpc('admin_search', { p_query: query, p_limit: limit }),

    setMessageStatus: (actorId, messageId, status) =>
      rpc('admin_set_message_status', { p_actor: actorId, p_message_id: messageId, p_status: status }),

    addStaff: (actorId, { userId, email, name, role }) =>
      rpc('admin_add_staff', { p_actor: actorId, p_user_id: userId, p_email: email, p_name: name, p_role: role }),

    updateStaff: (actorId, { id, name, role, active }) =>
      rpc('admin_update_staff', { p_actor: actorId, p_staff_id: id, p_name: name, p_role: role, p_active: active }),

    resetStaffPassword: (actorId, id) => rpc('admin_reset_staff_password', { p_actor: actorId, p_staff_id: id }),

    passwordChanged: (staffId) => rpc('admin_password_changed', { p_staff_id: staffId }),

    // The event screen (0005). Each change answers { changed, registration, totals }; a removal { removed, totals }.
    eventDetail: (slug) => rpc('admin_event', { p_slug: slug }),
    // One waiver wording a sign-up accepted (0011): its heading, texts and when it was first accepted, or null.
    waiver: (id) => rpc('admin_waiver', { p_id: id }),

    checkin: (actorId, { registrationId, entrantIds, checkedIn }) =>
      rpc('admin_checkin', { p_actor: actorId, p_registration_id: registrationId, p_entrant_ids: entrantIds, p_checked_in: checkedIn }),

    setPayment: (actorId, { registrationId, status, method, note }) =>
      rpc('admin_set_payment', { p_actor: actorId, p_registration_id: registrationId, p_status: status, p_method: method, p_note: note }),

    updateRegistration: (actorId, { registrationId, email, phone, people }) =>
      rpc('admin_update_registration', {
        p_actor: actorId, p_registration_id: registrationId, p_contact_email: email, p_contact_phone: phone,
        p_people: people.map((p) => ({ id: p.id, name: p.name })),
      }),

    removeRegistration: (actorId, { registrationId, reason, expected }) =>
      rpc('admin_remove_registration', { p_actor: actorId, p_registration_id: registrationId, p_reason: reason, p_expected_status: expected }),

    // Email (0006). Messages to entrants, the waiting passes, a pass again and the history.
    eventPassEmails: (slug) => rpc('admin_event_pass_emails', { p_event_slug: slug }),
    emailsSentToday: () => rpc('admin_emails_sent_today', {}),
    passWaiting: (slug = null) => rpc('admin_pass_waiting', { p_event_slug: slug }),

    listEmails: ({ kind, slug, beforeAt, beforeId, limit }) =>
      rpc('admin_list_emails', { p_kind: kind, p_event_slug: slug, p_before_created_at: beforeAt, p_before_id: beforeId, p_limit: limit }),
    emailDetail: (id) => rpc('admin_email_detail', { p_log_id: id }),
    emailRow: (id) => rpc('admin_email_row', { p_log_id: id }),

    queueEmail: (actorId, { requestId, slug, audience, ids, subject, body, includePass, expectedCount }) =>
      rpc('admin_email_queue', {
        p_actor: actorId, p_request_id: requestId, p_event_slug: slug, p_audience: audience, p_registration_ids: ids,
        p_subject: subject, p_body: body, p_include_pass: includePass, p_expected_count: expectedCount,
      }),
    takeEmail: (actorId, id, limit) => rpc('admin_email_take', { p_actor: actorId, p_log_id: id, p_limit: limit }),
    stopEmail: (actorId, id) => rpc('admin_email_stop', { p_actor: actorId, p_log_id: id }),
    retryEmail: (actorId, id) => rpc('admin_email_retry', { p_actor: actorId, p_log_id: id }),
    testEmail: (actorId, { requestId, slug, subject, body }) =>
      rpc('admin_email_test', { p_actor: actorId, p_request_id: requestId, p_event_slug: slug, p_subject: subject, p_body: body }),
    takePasses: (actorId, { slug, afterAt, afterId, limit }) =>
      rpc('admin_pass_take', { p_actor: actorId, p_event_slug: slug, p_after_at: afterAt, p_after_id: afterId, p_limit: limit }),
    resendPass: (actorId, { registrationId, requestId }) =>
      rpc('admin_pass_resend', { p_actor: actorId, p_registration_id: registrationId, p_request_id: requestId }),

    // Online payments (0007). The pay links in emails, each sign-up's PayPal payments, and the flags for owners.
    passCounts: (slug = null) => rpc('admin_pass_counts', { p_event_slug: slug }),
    payTokens: (ids) => rpc('pay_tokens', { p_registration_ids: ids }),
    registrationPayments: (slug, registrationId) =>
      rpc('admin_registration_payments', { p_event_slug: slug ?? null, p_registration_id: registrationId ?? null }),
    paymentFlags: () => rpc('admin_payment_flags', {}),

    // Events, results, records and claims (0008). Each change answers the screen's data again, so it redraws from
    // what was saved.
    createEvent: (actorId, { slug, fields }) => rpc('admin_event_create', { p_actor: actorId, p_slug: slug, p_fields: fields }),
    updateEvent: (actorId, { slug, updatedAt, fields }) =>
      rpc('admin_event_update', { p_actor: actorId, p_slug: slug, p_updated_at: updatedAt, p_fields: fields }),
    deleteEvent: (actorId, slug) => rpc('admin_event_delete', { p_actor: actorId, p_slug: slug }),
    results: (slug) => rpc('admin_results', { p_slug: slug }),
    saveResult: (actorId, { event, challenge, id, name, value, requestId }) =>
      rpc('admin_result_save', {
        p_actor: actorId, p_event_slug: event, p_challenge: challenge, p_result_id: id, p_name: name, p_value: value,
        p_request_id: requestId,
      }),
    removeResult: (actorId, id) => rpc('admin_result_remove', { p_actor: actorId, p_result_id: id }),
    publishResults: (actorId, { event, published }) =>
      rpc('admin_results_publish', { p_actor: actorId, p_event_slug: event, p_published: published }),
    // Step 41 (0019_episodes.sql): the winners' episode; both null clears it.
    setEpisode: (actorId, { event, title, url }) =>
      rpc('admin_event_episode', { p_actor: actorId, p_event_slug: event, p_title: title, p_url: url }),
    setRecord: (actorId, { resultId, challenge, name, value, date }) =>
      rpc('admin_record_set', {
        p_actor: actorId, p_result_id: resultId ?? null, p_challenge: challenge ?? null, p_name: name ?? null,
        p_value: value ?? null, p_date: date ?? null,
      }),
    assignClaim: (actorId, id) => rpc('admin_claim_assign', { p_actor: actorId, p_message_id: id }),
    dismissClaim: (actorId, id) => rpc('admin_claim_dismiss', { p_actor: actorId, p_message_id: id }),

    // Photos and videos (0009). The files themselves are in Vercel Blob: the routes reach it through lib/blob.js.
    media: (slug) => rpc('admin_media', { p_event_slug: slug ?? null }),
    mediaItem: (id) => rpc('admin_media_item_json', { p_id: id }),
    mediaFiles: (id) => rpc('admin_media_files_json', { p_id: id }),
    mediaUpload: (actorId, u, limitBytes) =>
      rpc('admin_media_upload', {
        p_actor: actorId, p_request_id: u.requestId, p_event_slug: u.event, p_kind: u.kind, p_file_type: u.fileType,
        p_file_bytes: u.fileBytes, p_thumb_bytes: u.thumbBytes, p_width: u.width, p_height: u.height,
        p_duration: u.duration, p_limit_bytes: limitBytes ?? null,
      }),
    mediaConfirm: (actorId, id, fileUrl, thumbUrl) =>
      rpc('admin_media_confirm', { p_actor: actorId, p_id: id, p_file_url: fileUrl, p_thumb_url: thumbUrl }),
    mediaUpdate: (actorId, id, fields) => rpc('admin_media_update', { p_actor: actorId, p_id: id, p_fields: fields }),
    mediaPlace: (actorId, { list, event, ids }) =>
      rpc('admin_media_place', { p_actor: actorId, p_list: list, p_event_slug: event, p_ids: ids }),
    // Step 40 (0018_flyers.sql): an event's flyers in order, and the open events between two days with none on the site.
    mediaFlyers: (actorId, { event, ids }) => rpc('admin_media_flyers', { p_actor: actorId, p_event_slug: event, p_ids: ids }),
    eventsWithoutFlyer: (from, to) => rpc('admin_events_without_flyer', { p_from: from, p_to: to }),
    mediaFeature: (actorId, id, feature) => rpc('admin_media_feature', { p_actor: actorId, p_id: id, p_feature: feature }),
    mediaDeletable: (actorId, id) => rpc('admin_media_deletable', { p_actor: actorId, p_id: id }),
    mediaDelete: (actorId, id) => rpc('admin_media_delete', { p_actor: actorId, p_id: id }),
    mediaUnfinished: () => rpc('admin_media_unfinished', {}),
    mediaClear: (actorId, ids) => rpc('admin_media_clear', { p_actor: actorId, p_ids: ids }),

    // The site document (0010). Every change answers the draft or the version as saved.
    site: () => rpc('admin_site', {}),
    siteVersion: (id) => rpc('admin_site_version', { p_id: id }),
    siteSave: (actorId, { doc, updatedAt, note }) =>
      rpc('admin_site_save', { p_actor: actorId, p_doc: doc, p_expected: updatedAt ?? null, p_note: note ?? null }),
    sitePublish: (actorId, { id, updatedAt }) => rpc('admin_site_publish', { p_actor: actorId, p_draft_id: id, p_expected: updatedAt }),
    siteDiscard: (actorId, { id, updatedAt }) => rpc('admin_site_discard', { p_actor: actorId, p_draft_id: id, p_expected: updatedAt }),
    siteRestore: (actorId, id) => rpc('admin_site_restore', { p_actor: actorId, p_version_id: id }),
    // The audit rows that say how many keys each version changed (lib/site/versions.js changesOf): numbers only.
    siteChanges: async (ids) => {
      if (!ids.length) return [];
      const { data, error } = await db().from('audit_log').select('target_id, action, details')
        .eq('target_type', 'site_version').in('target_id', ids)
        .in('action', ['site_published', 'site_draft_saved', 'site_restored'])
        .order('created_at', { ascending: true }).abortSignal(timeout());
      if (error) throw error;
      return data;
    },

    // Step 16: where the draft and the published version stand now, for Editor Mode's check every 30 seconds. No
    // documents: each version's id, number and times, the last draft that was discarded, and the names of who did it.
    siteState: async () => {
      const cols = 'id, number, status, updated_at, updated_by, published_at, published_by';
      const live = await db().from('site_versions').select(cols).in('status', ['draft', 'published']).abortSignal(timeout());
      if (live.error) throw live.error;
      // An archived version that was never published is a draft that was discarded (0010).
      const gone = await db().from('site_versions').select(cols).eq('status', 'archived').is('published_at', null)
        .order('updated_at', { ascending: false }).limit(1).abortSignal(timeout());
      if (gone.error) throw gone.error;
      const rows = [...(live.data || []), ...(gone.data || [])];
      const ids = [...new Set(rows.flatMap((r) => [r.updated_by, r.published_by]).filter(Boolean))];
      let staff = [];
      if (ids.length) {
        const s = await db().from('staff').select('id, display_name').in('id', ids).abortSignal(timeout());
        if (s.error) throw s.error;
        staff = s.data || [];
      }
      return { versions: rows, staff };
    },

    // How one email went. subject and body are kept on the email_log row for a pass (null otherwise).
    emailResult: ({ recipientId, claim, status, providerId, errorCode, httpStatus, subject, body }) =>
      rpc('admin_email_result', {
        p_recipient_id: recipientId, p_claim: claim, p_status: status, p_provider_id: providerId ?? null,
        p_error_code: errorCode ?? null, p_http_status: httpStatus ?? null, p_subject: subject ?? null, p_body: body ?? null,
      }),

    // Walk-ups at the door (step 24, 0014). The walk-up form asks the questions and shows the waiver of the version
    // live now (site_form_version, lib/form-store.js), and prices from the event row, as /api/register does.
    formVersion: (number) => readFormVersion(number),
    versionExists: (number) => versionExists(number),
    walkUpEvent: async (slug) => {
      const { data, error } = await db().from('events')
        .select('slug, name, status, kind, fee_adult_cents, fee_youth_cents, event_date, capacity')
        .eq('slug', slug).maybeSingle().abortSignal(timeout());
      if (error) throw error;
      return data;
    },
    addWalkUp: (actorId, w) =>
      rpc('admin_add_walk_up', {
        p_actor: actorId, p_request_id: w.requestId, p_event_slug: w.eventSlug,
        p_entrants: w.people.map((p) => ({ full_name: p.name, division: p.division, answers: p.answers || [] })),
        p_contact_email: w.email, p_contact_phone: w.phone, p_news_opt_in: w.newsOptIn,
        p_waiver_signed_name: w.waiverName, p_guardian_confirmed: w.guardianConfirmed,
        p_photo_permission: w.photoPermission, p_pass_code: w.passCode, p_total_cents: w.totalCents,
        p_payment_status: w.paymentStatus, p_answers: w.answers || [], p_form_version: w.formVersion,
        p_waiver: w.waiver, p_paid_method: w.method, p_check_in: w.checkIn,
      }),
    passEmailDetails: (registrationId) => rpc('pass_email_details', { p_registration_id: registrationId }),
    // The event a pass code is for (the door screen, step 24): its slug, name, date and status, or null.
    passEvent: async (code) => {
      const { data, error } = await db().from('registrations').select('events(slug, name, event_date, status)')
        .eq('pass_code', code).maybeSingle().abortSignal(timeout());
      if (error) throw error;
      return data && data.events ? data.events : null;
    },
    // Throws (42703) until 0014 is applied: walk_up and admin_add_walk_up come in the same transaction.
    walkUpsReady: async () => {
      const { error } = await db().from('registrations').select('walk_up').limit(0).abortSignal(timeout());
      if (error) throw error;
      return true;
    },
    // Step 25 (0015_signups.sql): the waitlist and the team's note on a sign-up.
    waitlist: (slug) => rpc('admin_waitlist', { p_slug: slug }),
    waitlistSummary: (slug) => rpc('admin_waitlist_summary', { p_slug: slug }),
    waitlistOffer: (actorId, slug, ids) => rpc('admin_waitlist_offer', { p_actor: actorId, p_slug: slug, p_ids: ids }),
    waitlistRemove: (actorId, id) => rpc('admin_waitlist_remove', { p_actor: actorId, p_id: id }),
    waitlistRestore: (actorId, id) => rpc('admin_waitlist_restore', { p_actor: actorId, p_id: id }),
    waitlistExport: (actorId, slug) => rpc('admin_waitlist_export', { p_actor: actorId, p_slug: slug }),
    // Today: the open events ahead with people waiting and a spot free. [{ slug, name, event_date, waiting, spots_free }]
    waitlistToday: () => rpc('admin_waitlist_today', {}),
    registrationNote: (actorId, registrationId, note) =>
      rpc('admin_registration_note', { p_actor: actorId, p_registration_id: registrationId, p_note: note }),
    // Step 26 (0016): replies, handing a message to a teammate, a booking's stage, a volunteer's state, the bookings
    // and an event's volunteers. Each change answers the message as admin_message_json gives it.
    messagesExtras: (ids) => rpc('admin_messages_extras', { p_message_ids: ids }),
    teammates: () => rpc('admin_teammates', {}),
    replyMessage: (actorId, { id, requestId, subject, body }) =>
      rpc('admin_message_reply', { p_actor: actorId, p_message_id: id, p_request_id: requestId, p_subject: subject, p_body: body }),
    assignMessage: (actorId, { id, to }) => rpc('admin_message_assign', { p_actor: actorId, p_message_id: id, p_to: to }),
    stageMessage: (actorId, { id, stage, day, start, priceCents }) =>
      rpc('admin_message_stage', { p_actor: actorId, p_message_id: id, p_stage: stage, p_day: day, p_start: start, p_price_cents: priceCents }),
    volunteerMessage: (actorId, { id, state }) => rpc('admin_message_volunteer', { p_actor: actorId, p_message_id: id, p_state: state }),
    bookings: (pastLimit) => rpc('admin_bookings', { p_past_limit: pastLimit }),
    eventVolunteers: (slug) => rpc('admin_event_volunteers', { p_event_slug: slug }),
    // The published site document (0010's public_site), for the role and offer names: { number, doc, ... } or null.
    publicSite: () => rpc('public_site', {}),
    // Step 23's filtered list with Mine (the messages handed to staffId and not done) and its count, from 0016.
    listMessagesV2: ({ staffId, kind, status, mine, beforeAt, beforeId, limit }) =>
      rpc('admin_list_messages_v2', {
        p_staff: staffId, p_kind: kind ?? null, p_status: status ?? null, p_mine: mine === true,
        p_before_created_at: beforeAt ?? null, p_before_id: beforeId ?? null, p_limit: limit,
      }),
    // Step 37: the events ahead, each with where it is and how many of its volunteers are confirmed, for Today's next
    // event (no names, no messages: the place's two columns and the ids to count). One read, beside the overview. From
    // step 48 with its own sunset time.
    upcoming: async (today) => {
      const { data, error } = await db().from('events').select('slug, venue, city, sunset_time, messages!messages_event_id_fkey(id)')
        .in('status', ['open', 'closed']).gte('event_date', today)
        .eq('messages.kind', 'volunteer').eq('messages.volunteer_state', 'confirmed').abortSignal(timeout());
      if (error) throw error;
      return (data || []).map((e) => ({ slug: e.slug, venue: e.venue, city: e.city, sunset_time: e.sunset_time ?? null, confirmed: (e.messages || []).length }));
    },
    // Step 48: the events of the last few days and today's, with what Today's band counts: who is in, what is paid and
    // signed, the results' values and when an email went. No name, no address, no message. On most days there is none.
    nights: async (from, to) => {
      const { data, error } = await db().from('events')
        .select('slug, name, event_date, city, checkin_time, start_time, sunset_time, challenges, results_published_at, '
          + 'entrants!entrants_event_id_fkey(checked_in_at), registrations!registrations_event_id_fkey(payment_status, total_cents, paid_at, waiver_signed_at), '
          + 'results!results_event_id_fkey(challenge, value), email_log!email_log_event_id_fkey(created_at)')
        .in('status', ['open', 'closed', 'past']).gte('event_date', from).lte('event_date', to)
        .eq('email_log.kind', 'event_message').abortSignal(timeout());
      if (error) throw error;
      return data || [];
    },
    // Step 48: what Events' timeline is made of (lib/admin/timeline.js): every event but the drafts with its results,
    // how many of its volunteers are confirmed, and when an email to everyone going went. No address, no message.
    timeline: async () => {
      const { data, error } = await db().from('events')
        .select('slug, status, event_date, start_time, venue, sunset_time, results!results_event_id_fkey(challenge, value, name), '
          + 'messages!messages_event_id_fkey(id), email_log!email_log_event_id_fkey(created_at)')
        .in('status', ['open', 'closed', 'past'])
        .eq('messages.kind', 'volunteer').eq('messages.volunteer_state', 'confirmed')
        .eq('email_log.kind', 'event_message').eq('email_log.audience', 'all').abortSignal(timeout());
      if (error) throw error;
      return data || [];
    },
    // Today's step 26 counts: { mine, bookings, volunteers: [{ slug, event_date, to_confirm }] }.
    messagesToday: (staffId) => rpc('admin_messages_today', { p_staff: staffId }),
    // Step 27 (0017_numbers.sql): Numbers, one function per kind of number, and Activity. Reads only.
    numbersEvents: () => rpc('admin_numbers_events', {}),
    numbersSignups: (event, compare) => rpc('admin_numbers_signups', { p_event: event ?? null, p_compare: compare ?? [] }),
    numbersPayments: () => rpc('admin_numbers_payments', {}),
    numbersReturning: () => rpc('admin_numbers_returning', {}),
    // Step 49 (0020_payments_record.sql): the payments record. Reads only: admin_set_payment and the others above write it.
    paymentEntries: ({ method, event, when, before, limit }) =>
      rpc('admin_payment_entries', { p_method: method ?? null, p_event: event ?? null, p_when: when ?? null, p_before: before ?? null, p_limit: limit ?? null }),
    paymentReceipt: (id) => rpc('admin_payment_receipt', { p_entry: id }),
    registrationEntries: (slug, registrationId) => rpc('admin_registration_entries', { p_event_slug: slug, p_registration_id: registrationId }),
    unpaidSignups: (limit) => rpc('admin_unpaid_signups', { p_limit: limit }),
    activity: ({ beforeAt, beforeId, staff, event, actions, limit }) =>
      rpc('admin_activity', {
        p_before_at: beforeAt ?? null, p_before_id: beforeId ?? null, p_staff: staff ?? null, p_event: event ?? null,
        p_actions: actions ?? null, p_limit: limit,
      }),
  };
}
