// The portal's database calls, through the shared secret-key client (lib/db.js). Server only.
//
// Simple reads use the query builder. Anything that changes the team, a message, a sign-up or the audit log goes
// through one of the admin_ functions in supabase/migrations/0004_team_portal.sql and 0005_entrants_checkin.sql, so
// the rule check, the change and its audit row happen in one transaction. Every function throws the Supabase error on failure; a P0001 error carries a short
// code as its message (see dbCode).

import { db } from '../db.js';

const TIMEOUT_MS = 8000;
const STAFF_COLUMNS = 'id, user_id, email, display_name, role, active, must_change_password, last_seen_at, created_at';

// The code a database function raised, such as 'last_owner', or null for any other error.
export function dbCode(error) {
  return error && error.code === 'P0001' && typeof error.message === 'string' ? error.message : null;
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
  };
}
