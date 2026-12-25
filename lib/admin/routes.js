// The portal's routes: the table the dispatcher (lib/admin/router.js) reads, and one handler for each.
//
// Every handler gets ctx:
//   ctx.request, ctx.url     the request, and its URL (for query parameters)
//   ctx.body                 the JSON body of a POST, already read and checked to be an object; {} for a GET
//   ctx.user, ctx.staff      the Supabase user and the staff row (not set for the public login route)
//   ctx.accessToken          the access token this request was allowed with
//   ctx.setSession(s)        put a new Supabase session in the cookies on the answer
//   ctx.clearSession()       remove both cookies on the answer
//   ctx.deps                 { auth, store, blob, sendEmail, paypal(config), bitcoin(config), sleep, limit, limitFor, env, now, pick, log, purgeSite, purgeTag, purgePhotos,
//                              checkLinks }
// and answers a Response. The access rules in the table are applied before the handler runs.
//
// Logs carry codes only: never an address, a name, a password, a token or a cookie.
//
// Step 18: the handlers are in lib/admin/handlers/, one file per area: shared.js (the answers more than one area
// gives, and the dispatcher's signedOut, authDown and dbAnswer), account.js, team.js, event.js, email.js, results.js,
// media.js and site.js (and, from step 23, today.js; from step 24, door.js). This file keeps the table and the body sizes.

import { ROLES } from './team.js';
import { SITE_BODY_BYTES } from '../site/versions.js';
import { LINKS_BODY_BYTES } from '../site/links.js';
import { login, logout, me, changePassword } from './handlers/account.js';
import { listMessages, setMessageStatus, listStaff, addStaff, resetStaff, updateStaff } from './handlers/team.js';
import { today, search } from './handlers/today.js';
import {
  overview, timeline, eventDetail, checkin, payment, resolvePayment, updateRegistration, removeRegistration, exportCsv, waiver,
  createEvent, updateEvent, deleteEvent,
} from './handlers/event.js';
import {
  listEmails, emailDetail, emailPreview, emailTest, emailSend, emailContinue, emailStop, emailRetry, passesSend,
  passResend,
} from './handlers/email.js';
import {
  resultsScreen, saveResult, removeResult, publishResults, setEpisode, setRecord, assignClaim, dismissClaim,
} from './handlers/results.js';
import {
  mediaScreen, mediaUpload, mediaConfirm, mediaUpdate, mediaPlace, mediaFeature, mediaDelete, mediaClear,
} from './handlers/media.js';
import {
  siteScreen, sitePreviewLink, siteMedia, siteVersion, siteDraft, sitePublish, siteDiscard, siteRestore, siteState,
  siteCheckLinks,
} from './handlers/site.js';
import { walkUpForm, addWalkUp, passEvent } from './handlers/door.js';
import { waitlistScreen, waitlistOffer, waitlistRemove, waitlistRestore, waitlistExport, registrationNote } from './handlers/waitlist.js';
import {
  replyToMessage, assignMessage, setStage, setVolunteerState, listTeammates, listBookings, eventVolunteers,
} from './handlers/messages.js';
import { numbersScreen, numbersExport, activityScreen } from './handlers/numbers.js';
import { paymentsScreen, paymentReceipt, paymentsExport, paymentsGuide } from './handlers/payments.js';
import { checkPayments, refundPayment } from './handlers/paypal.js';
import { bitcoinCode, checkBitcoinNow } from './handlers/bitcoin.js';

// The tests read these messages here, as before step 18.
export { WRONG_LOGIN } from './handlers/account.js';
export { EMAIL_OFF } from './handlers/email.js';
export { CHANGED_ELSEWHERE } from './handlers/event.js';
export { LINKS_RATE_MESSAGE } from './handlers/site.js';

// ---------------------------------------------------------------- the table

const ANY_ROLE = ROLES;
// A message of 5,000 characters and 500 picked sign-ups fit with room to spare; every other route keeps 10 KB.
export const COMPOSER_BODY_BYTES = 64 * 1024;
// An event with a schedule of 20 lines in any script fits in 32 KB.
export const EVENT_BODY_BYTES = 32 * 1024;
// A gallery of 500 ids fits in 24 KB.
export const PLACE_BODY_BYTES = 24 * 1024;
// A walk-up is a sign-up: /api/register's 32 KB.
export const WALKUP_BODY_BYTES = 32 * 1024;

// access: 'public' (no session needed) or 'signed_in'. roles: who may call it. duringPasswordChange: still allowed
// while must_change_password is set. maxBody: the largest JSON body the route reads, when not 10 KB.
export const ROUTES = Object.freeze({
  'POST login': { access: 'public', handler: login },
  'POST logout': { access: 'signed_in', roles: ANY_ROLE, duringPasswordChange: true, handler: logout },
  'GET me': { access: 'signed_in', roles: ANY_ROLE, duringPasswordChange: true, handler: me },
  'POST password': { access: 'signed_in', roles: ANY_ROLE, duringPasswordChange: true, handler: changePassword },
  'GET overview': { access: 'signed_in', roles: ['owner', 'staff'], handler: overview },
  // step 48: what Events' timeline shows beside the overview: who won, who came, what the next event has ready
  'GET timeline': { access: 'signed_in', roles: ['owner', 'staff'], handler: timeline },
  // step 23: Today's rows and next event in one answer, and the search (its words in a header, never the address)
  'GET today': { access: 'signed_in', roles: ['owner', 'staff'], handler: today },
  'GET search': { access: 'signed_in', roles: ['owner', 'staff'], handler: search },
  'GET messages': { access: 'signed_in', roles: ['owner', 'staff'], handler: listMessages },
  'POST messages/status': { access: 'signed_in', roles: ['owner', 'staff'], handler: setMessageStatus },
  'GET staff': { access: 'signed_in', roles: ['owner'], handler: listStaff },
  'POST staff': { access: 'signed_in', roles: ['owner'], handler: addStaff },
  'POST staff/reset': { access: 'signed_in', roles: ['owner'], handler: resetStaff },
  'POST staff/update': { access: 'signed_in', roles: ['owner'], handler: updateStaff },
  'GET event': { access: 'signed_in', roles: ['owner', 'staff'], handler: eventDetail },
  'POST checkin': { access: 'signed_in', roles: ['owner', 'staff'], handler: checkin },
  'POST payment': { access: 'signed_in', roles: ['owner', 'staff'], handler: payment },
  'POST registration/update': { access: 'signed_in', roles: ['owner'], handler: updateRegistration },
  'POST registration/remove': { access: 'signed_in', roles: ['owner'], handler: removeRegistration },
  'GET export': { access: 'signed_in', roles: ['owner'], handler: exportCsv },
  'GET waiver': { access: 'signed_in', roles: ['owner', 'staff'], handler: waiver },
  'GET emails': { access: 'signed_in', roles: ['owner'], handler: listEmails },
  'GET email': { access: 'signed_in', roles: ['owner'], handler: emailDetail },
  'POST email/preview': { access: 'signed_in', roles: ['owner'], maxBody: COMPOSER_BODY_BYTES, handler: emailPreview },
  'POST email/test': { access: 'signed_in', roles: ['owner'], maxBody: COMPOSER_BODY_BYTES, handler: emailTest },
  'POST email/send': { access: 'signed_in', roles: ['owner'], maxBody: COMPOSER_BODY_BYTES, handler: emailSend },
  'POST email/continue': { access: 'signed_in', roles: ['owner'], handler: emailContinue },
  'POST email/stop': { access: 'signed_in', roles: ['owner'], handler: emailStop },
  'POST email/retry': { access: 'signed_in', roles: ['owner'], handler: emailRetry },
  'POST passes/send': { access: 'signed_in', roles: ['owner'], handler: passesSend },
  'POST pass/resend': { access: 'signed_in', roles: ['owner', 'staff'], handler: passResend },
  'POST payments/resolve': { access: 'signed_in', roles: ['owner'], handler: resolvePayment },
  'POST event/create': { access: 'signed_in', roles: ['owner'], maxBody: EVENT_BODY_BYTES, handler: createEvent },
  'POST event/update': { access: 'signed_in', roles: ['owner'], maxBody: EVENT_BODY_BYTES, handler: updateEvent },
  'POST event/delete': { access: 'signed_in', roles: ['owner'], handler: deleteEvent },
  'GET results': { access: 'signed_in', roles: ['owner', 'staff'], handler: resultsScreen },
  'POST results/save': { access: 'signed_in', roles: ['owner', 'staff'], handler: saveResult },
  'POST results/remove': { access: 'signed_in', roles: ['owner', 'staff'], handler: removeResult },
  // taking results down is for owners: the handler checks it
  'POST results/publish': { access: 'signed_in', roles: ['owner', 'staff'], handler: publishResults },
  // step 41: the winners' episode, set or cleared
  'POST results/episode': { access: 'signed_in', roles: ['owner', 'staff'], handler: setEpisode },
  // a record by hand is for owners: the handler checks it
  'POST record/set': { access: 'signed_in', roles: ['owner', 'staff'], handler: setRecord },
  'POST claims/assign': { access: 'signed_in', roles: ['owner', 'staff'], handler: assignClaim },
  'POST claims/dismiss': { access: 'signed_in', roles: ['owner', 'staff'], handler: dismissClaim },
  'GET media': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaScreen },
  'POST media/upload': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaUpload },
  'POST media/confirm': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaConfirm },
  'POST media/update': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaUpdate },
  'POST media/place': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: PLACE_BODY_BYTES, handler: mediaPlace },
  'POST media/feature': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaFeature },
  // staff may delete only their own upload while it has never been shown: the database checks it
  'POST media/delete': { access: 'signed_in', roles: ['owner', 'staff'], handler: mediaDelete },
  'POST media/clear': { access: 'signed_in', roles: ['owner'], handler: mediaClear },
  'GET site': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteScreen },
  'GET site/version': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteVersion },
  'POST site/draft': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: SITE_BODY_BYTES, handler: siteDraft },
  // refused on a preview deployment: the handler checks it
  'POST site/publish': { access: 'signed_in', roles: ['owner', 'staff'], handler: sitePublish },
  'POST site/discard': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteDiscard },
  'POST site/restore': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteRestore },
  'POST site/preview-link': { access: 'signed_in', roles: ['owner', 'staff'], handler: sitePreviewLink },
  'GET site/media': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteMedia },
  'GET site/state': { access: 'signed_in', roles: ['owner', 'staff'], handler: siteState },
  'POST site/check-links': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: LINKS_BODY_BYTES, handler: siteCheckLinks },
  // step 24: walk-ups at the door (lib/admin/handlers/door.js). The body is the public sign-up's, so its size too.
  'GET walkup': { access: 'signed_in', roles: ['owner', 'staff'], handler: walkUpForm },
  'POST walkup': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: WALKUP_BODY_BYTES, handler: addWalkUp },
  'GET pass': { access: 'signed_in', roles: ['owner', 'staff'], handler: passEvent },
  // step 25: the waitlist and the team's note on a sign-up
  'GET waitlist': { access: 'signed_in', roles: ['owner', 'staff'], handler: waitlistScreen },
  'POST waitlist/offer': { access: 'signed_in', roles: ['owner', 'staff'], handler: waitlistOffer },
  'POST waitlist/remove': { access: 'signed_in', roles: ['owner', 'staff'], handler: waitlistRemove },
  'POST waitlist/restore': { access: 'signed_in', roles: ['owner', 'staff'], handler: waitlistRestore },
  'GET waitlist/export': { access: 'signed_in', roles: ['owner'], handler: waitlistExport },
  'POST registration/note': { access: 'signed_in', roles: ['owner', 'staff'], handler: registrationNote },
  // Step 26: replies, handing a message to a teammate, booking stages, Bookings and the volunteer list. Emailing an
  // event's volunteers is email/preview, email/test and email/send with a volunteer audience (owners).
  'POST message/reply': { access: 'signed_in', roles: ['owner', 'staff'], maxBody: COMPOSER_BODY_BYTES, handler: replyToMessage },
  'POST message/assign': { access: 'signed_in', roles: ['owner', 'staff'], handler: assignMessage },
  'POST message/stage': { access: 'signed_in', roles: ['owner', 'staff'], handler: setStage },
  'POST message/volunteer': { access: 'signed_in', roles: ['owner', 'staff'], handler: setVolunteerState },
  'GET teammates': { access: 'signed_in', roles: ['owner', 'staff'], handler: listTeammates },
  'GET bookings': { access: 'signed_in', roles: ['owner', 'staff'], handler: listBookings },
  'GET volunteers': { access: 'signed_in', roles: ['owner', 'staff'], handler: eventVolunteers },
  // step 27: how people paid and the returning athletes are for owners: the handler checks it
  'GET numbers': { access: 'signed_in', roles: ['owner', 'staff'], handler: numbersScreen },
  'GET numbers/export': { access: 'signed_in', roles: ['owner'], handler: numbersExport },
  'GET activity': { access: 'signed_in', roles: ['owner'], handler: activityScreen },
  // step 49: the payments record
  'GET payments': { access: 'signed_in', roles: ['owner'], handler: paymentsScreen },
  'GET payments/entry': { access: 'signed_in', roles: ['owner'], handler: paymentReceipt },
  'GET payments/export': { access: 'signed_in', roles: ['owner'], handler: paymentsExport },
  'GET payments/guide': { access: 'signed_in', roles: ['owner'], handler: paymentsGuide },
  // step 50: money sent back through PayPal, and whether PayPal is ready
  'POST payments/check': { access: 'signed_in', roles: ['owner'], handler: checkPayments },
  'POST payments/refund': { access: 'signed_in', roles: ['owner'], handler: refundPayment },
  // step 51: a sign-up's Bitcoin invoice for its code at the door, and "Is Bitcoin ready?"
  'POST bitcoin/code': { access: 'signed_in', roles: ['owner', 'staff'], handler: bitcoinCode },
  'POST bitcoin/check': { access: 'signed_in', roles: ['owner'], handler: checkBitcoinNow },
});
