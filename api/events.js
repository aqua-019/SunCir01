// GET /api/events
// 200 { events: [ ...open or closed events, with fees, capacity, going, spots_left and volunteers ] }
//     schedule is the running order, and an event with a winners' episode (step 41) has episode: { title, url }.
//     volunteers is { <role id>: <distinct volunteer addresses> }, or null if the counts could not be read.
// 500 { error: { code: 'unavailable', message, field: null } } when the database cannot be read.
// Draft and past events are never returned. See lib/events.js for the shape of one event.

import { db } from '../lib/db.js';
import { publicEvents, volunteerCounts } from '../lib/events.js';
import { json, errorResponse, codeOf } from '../lib/http.js';

const TIMEOUT_MS = 5000;

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return errorResponse(405, 'method_not_allowed', 'Use GET.', null, { allow: 'GET' });
    }
    try {
      const [events, volunteers] = await Promise.all([
        db().rpc('list_public_events').abortSignal(AbortSignal.timeout(TIMEOUT_MS)),
        // A missing count must not take the events list down with it.
        Promise.resolve(db().rpc('list_volunteer_counts').abortSignal(AbortSignal.timeout(TIMEOUT_MS))).catch((error) => ({ error })),
      ]);
      if (events.error) throw events.error;
      let counts = null;
      if (volunteers.error) console.error('events: volunteer counts unavailable:', codeOf(volunteers.error));
      else counts = volunteerCounts(volunteers.data);
      return json(200, { events: publicEvents(events.data, counts) });
    } catch (err) {
      console.error('events: could not read events:', codeOf(err));
      return errorResponse(500, 'unavailable', 'Events cannot be loaded right now.');
    }
  },
};
