// GET /api/events
// 200 { events: [ ...open or closed events, with fees, capacity, going and spots_left ] }
// 500 { error: { code: 'unavailable', message, field: null } } when the database cannot be read.
// Draft and past events are never returned. See lib/events.js for the shape of one event.

import { db } from '../lib/db.js';
import { publicEvents } from '../lib/events.js';
import { json, errorResponse } from '../lib/http.js';

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return errorResponse(405, 'method_not_allowed', 'Use GET.', null, { allow: 'GET' });
    }
    try {
      const { data, error } = await db().rpc('list_public_events').abortSignal(AbortSignal.timeout(5000));
      if (error) throw error;
      return json(200, { events: publicEvents(data) });
    } catch (err) {
      console.error('events: could not read events:', err?.code || '', err?.message || err);
      return errorResponse(500, 'unavailable', 'Events cannot be loaded right now.');
    }
  },
};
