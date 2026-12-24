/* The portal's help: "How do I…". Editor Mode's topics (step 16) and, from step 23, the rest of the portal's, as data,
   with their search, pure (window.SCHELP). Editor Mode's panel (editor-help.js, SCEDITHELP) shows Editor Mode's topics;
   the portal's help screen (#help, portal-help.js) searches both. Portal words: none of this is in the site document,
   and nothing here reaches the public site.

   Each topic: { id, title (the question), steps (2 to 6 short lines), go (the Editor or portal address "Take me there"
   opens), keywords }. groups says which topic a group's "?" opens. A classic script, loaded before editor-help.js and
   portal-help.js. */
(function (root) {
  'use strict';

  var TOPICS = [
    { id: 'words', title: 'How do I change words on the site?', go: '#editor/section-hero',
      steps: [
        'Choose a page or a section in the outline, or tap a word in the preview.',
        'Type in its box. The preview shows the change as you type.',
        'Your changes save by themselves into the draft. Nothing changes on the site until you publish.',
        'Back to the original, under each box, shows the first words and can put them back.'
      ],
      keywords: ['words', 'text', 'edit', 'change', 'copy', 'typo', 'spelling', 'heading', 'button', 'wording', 'rewrite', 'bold', 'link'] },
    { id: 'find', title: 'How do I find a word quickly?', go: '#editor/search',
      steps: [
        'Type a few letters of it in Find any text, at the top of the outline.',
        'Every match shows with where it is. Choose one to open its box; the preview scrolls to it.',
        'Capitals and accents do not matter: cafe finds Café.'
      ],
      keywords: ['find', 'search', 'look up', 'where is', 'locate', 'word'] },
    { id: 'photos', title: 'How do I add or replace a photo or a video?', go: '#media/upload',
      steps: [
        'Open Photos and video, under More, and press Upload. On a phone, pick from your photos.',
        'Write its alt text: what the photo shows, for people who cannot see it. A photo needs it before it can go on the site; a video needs a caption.',
        'Press Show on the site. New uploads stay hidden until then.',
        'To replace one, upload the new one, put it in the old one\'s place, then hide or delete the old one.',
        'Show on the site, turned off, hides one. You can delete your own upload until it has been on the site; an owner can delete any. If the site uses it, a question says where first.',
        'An upload that stopped half way is under Unfinished uploads after a day: an owner can clear them.'
      ],
      keywords: ['photo', 'picture', 'image', 'upload', 'video', 'alt text', 'replace', 'caption', 'media', 'logo', 'hide', 'delete', 'remove', 'unfinished uploads'] },
    { id: 'places', title: 'How do I choose the home strip, the reel and the drone video?', go: '#media/home',
      steps: [
        'Photos and video, in the outline, shows what the home strip, the reel and the drone video use now.',
        'Press Change: Photos and video opens at that place.',
        'Put four photos in the home strip, left to right, and choose one video each for the reel and the drone line.',
        'With no drone video the site shows none. An event with no photos has no photo strip on the board.',
        'These change the site as soon as you place them: they are not part of the draft.'
      ],
      keywords: ['home strip', 'reel', 'drone', 'recap', 'video', 'gallery', 'order', 'photos', 'slot'] },
    { id: 'arrange', title: 'How do I move, hide or show a section, or show it on phones or computers only?', go: '#editor/arrange',
      steps: [
        'Open Arrange the home page.',
        'Move up and Move down change a section\'s place. On a computer you can also drag it.',
        'Show: Everywhere, Phones only, Computers only or Hidden. The top always shows, first.',
        'Layout changes how a section is laid out. Moving sections and layouts are on a tablet or computer.',
        'The background goes from sunset to night to first light down the page. It follows the order by itself: there is nothing to set.'
      ],
      keywords: ['move', 'order', 'reorder', 'hide', 'hidden', 'show', 'phone', 'computer', 'mobile', 'desktop', 'layout', 'arrange', 'section', 'background', 'evening'] },
    { id: 'add', title: 'How do I add a section?', go: '#editor/arrange',
      steps: [
        'Open Arrange the home page.',
        'Press Add a section here under the section it should follow.',
        'Pick a kind: text, text and image, photos, a video, a call to action, sponsors, a quote or numbers.',
        'Write its words in the fields that open. Duplicate copies a section; Delete takes it out, with Undo.'
      ],
      keywords: ['add', 'new section', 'library', 'sponsors', 'quote', 'numbers', 'call to action', 'text and image', 'photos', 'video', 'block'] },
    { id: 'banner', title: 'How do I show an announcement with dates?', go: '#editor/banner',
      steps: [
        'Open Header and footer, then Announcement banner.',
        'Turn on Show the banner and write its words: one line, with bold and links only.',
        'Choose its colour, and if you like the first and the last day it shows. Both days count, in New York time.',
        'The line under the title says whether it is showing now.'
      ],
      keywords: ['banner', 'announcement', 'notice', 'alert', 'dates', 'start', 'end', 'message bar', 'news'] },
    { id: 'social', title: 'How do I add or change the links to our groups?', go: '#editor/list-social',
      steps: [
        'Open Social links, under Lists. They are the round icons at the foot of the home page and of the phone menu.',
        'Press Add a link and choose the network: Facebook, Meetup, Linktree, Instagram or YouTube.',
        'Write its label, such as Our Facebook group: it shows when someone points at the icon, and a screen reader says it.',
        'Paste the address from your browser. If its end is for tracking, it is taken off and a line says so: open the link to check it.',
        'Up and Down change the order, and Remove takes a link out. There can be up to 8; with none, no icons show.',
        'The words over the icons are in Header and footer. It all saves by itself as a draft, and goes live when you publish.'
      ],
      keywords: ['social', 'facebook', 'meetup', 'instagram', 'linktree', 'youtube', 'group', 'icon', 'follow', 'find us', 'footer', 'link', 'profile', 'community', 'remove', 'delete', 'draft'] },
    { id: 'sponsors', title: 'How do I add a sponsor, or show one on an event?', go: '#editor/list-sponsors',
      steps: [
        'Open Sponsors, under Lists, and press Add a sponsor. Write their name, choose their logo and paste their site\'s address.',
        'Choose their tier, or No tier. Sort by tier puts the whole list in order.',
        'To show them on events, choose the first and the last month they support. The line under the months names the events they will show on: an upcoming one\'s card, and the board once it has results.',
        'With no months they are on no event, only in the Sponsors section.',
        'The Sponsors section is added in Arrange the home page. Who it shows is there: the current sponsors, or all of them.',
        'It all saves by itself as a draft, and goes live when you publish.'
      ],
      keywords: ['sponsor', 'sponsors', 'partner', 'founding', 'gold', 'silver', 'bronze', 'in kind', 'tier', 'logo', 'month', 'months', 'dates', 'give', 'change', 'remove', 'delete', 'draft', 'season', 'thanks', 'support', 'event card'] },
    { id: 'podcast', title: 'How do I change the Podcast section, or where to listen?', go: '#editor/section-podcast',
      steps: [
        'Open The podcast, under Home page in the outline, to change its words.',
        'Where to listen is in Podcast links, under Lists. Press Add a link, choose Spotify, Apple Podcasts, YouTube or Buzzsprout, and write the word beside its icon.',
        'Paste the show\'s address there. If its end is for tracking, it is taken off and a line says so: open the link to check it.',
        'Up and Down change the order, and Remove takes a link out. There can be up to 6.',
        'An episode is not added here: open its event in the portal, then Results, then The winners\u2019 episode. The section shows the latest six.',
        'With no link and no episode, the section does not show. Words and links go live when you publish.'
      ],
      keywords: ['podcast', 'episode', 'show', 'listen', 'spotify', 'apple', 'youtube', 'buzzsprout', 'winners', 'interview', 'link', 'headphones'] },
    { id: 'look', title: 'How do I change the look?', go: '#editor/look',
      steps: [
        'Open Look.',
        'Under Colours, choose one of the four colour sets: Dusk, Graphite, Sunrise or High contrast. Dusk is the site\'s own.',
        'Turn motion, particle water or sound off if you need to.',
        'Particle water is the water at the top and the fine particles behind every page. Turn it off if the pages feel slow or busy.',
        'The preview shows the new look. It goes live when you publish.'
      ],
      keywords: ['theme', 'look', 'colour', 'color', 'colours', 'colour set', 'dusk', 'graphite', 'sunrise', 'light', 'style', 'dark', 'contrast', 'motion', 'animation', 'water', 'particles', 'sound', 'design'] },
    { id: 'questions', title: 'How do I add questions to a form?', go: '#editor/form-signup',
      steps: [
        'Open Forms and choose the form: sign-up, the booking request, the volunteer form or Message the team.',
        'Press Add a question and pick its kind.',
        'Write the question and say whether it is required. On sign-up, choose who is asked and on which events.',
        'Show in the preview opens the form to try it. Ask only what you need, and never for card, bank or ID numbers.'
      ],
      keywords: ['question', 'form', 'ask', 'field', 'sign-up', 'signup', 'booking', 'volunteer', 'contact', 't-shirt', 'required'] },
    { id: 'waiver', title: 'How do I change the waiver?', go: '#editor/window-signup',
      steps: [
        'Open the sign-up window\'s words and find the waiver: its heading, its short text and its full text.',
        'Change the words. Everyone who signed up before keeps the waiver they accepted.',
        'When you publish, tick I have read the new waiver first.'
      ],
      keywords: ['waiver', 'liability', 'agree', 'legal', 'terms', 'release', 'consent'] },
    { id: 'phone', title: 'How do I see it on a phone before it goes live?', go: '#editor',
      steps: [
        'On a computer, choose Phone above the preview: it shows the page 390 pixels wide.',
        'On a phone, press Preview in the bar. Back to editing returns to the same place.',
        'The preview shows the draft as it is now, before it goes live.'
      ],
      keywords: ['phone', 'mobile', 'preview', 'see', 'before', 'live', 'test', 'tablet', 'width', 'check'] },
    { id: 'share', title: 'How do I share a preview with someone?', go: '#editor/history',
      steps: [
        'Press More in the bar, then Copy a preview link (24 hours).',
        'Send the link to whoever should look. It works for 24 hours without signing in, and search engines never list it.',
        'It shows the draft as last saved. In History every version has its own link.'
      ],
      keywords: ['share', 'link', 'preview', 'send', 'show someone', 'review', 'approve', 'feedback'] },
    { id: 'publish', title: 'How do I publish, and what does the checklist mean?', go: '#editor',
      steps: [
        'Press Publish in the bar.',
        'Before you publish lists what to look at. Needs your tick must be ticked; Check is worth fixing first; Good to know is for your information.',
        'Fix it takes you to the place. Publish now, or Publish anyway, puts the draft live.',
        'The site shows the new version at once, or within the hour.'
      ],
      keywords: ['publish', 'live', 'go live', 'checklist', 'check', 'warning', 'before you publish', 'all clear', 'broken link'] },
    { id: 'undo', title: 'How do I undo a publish?', go: '#editor/history',
      steps: [
        'Open History.',
        'Find the version before the bad one and press Restore: it becomes the draft.',
        'Press Publish. The bad version stays in the history.'
      ],
      keywords: ['undo', 'revert', 'rollback', 'go back', 'mistake', 'history', 'restore', 'previous version'] },
    { id: 'together', title: 'What happens when two of us edit at once?', go: '#editor',
      steps: [
        'Editor Mode looks every 30 seconds for changes made on another phone or tab.',
        'If someone saves while you have nothing unsaved, their changes load in your editor, and a line says who and when.',
        'If you have unsaved changes, choose See what they changed, Load theirs or Keep mine for now. Nothing is overwritten without your tap.',
        'A publish or a discard somewhere else is told the same way.'
      ],
      keywords: ['two people', 'together', 'conflict', 'someone else', 'same time', 'overwrite', 'colleague', 'another tab', 'team'] },
    { id: 'elsewhere', title: 'What can\'t I change here, and where do I change it?', go: '#events',
      steps: [
        'Prices, dates and spots: the event\'s Details, from Events.',
        'Results: the event\'s Results.',
        'Photo captions and alt text: Photos and video, under More.',
        'The core sign-up fields (the names, adult or youth, email, phone and the waiver box) and the portal itself cannot be changed.'
      ],
      keywords: ['price', 'fee', 'cost', 'date', 'time', 'spots', 'capacity', 'results', 'caption', 'alt text', 'portal', 'sign-up fields', 'cannot', 'can\'t', 'event'] }
  ];

  // Step 23: the rest of the portal's jobs. In the order the help screen lists them, after Today's.
  var PORTAL = [
    { id: 'today', title: 'What does Today show?', go: '#today',
      steps: [
        'On an event\'s day: the sky at this hour, and one button with the next thing to do, from the door list to the results. It changes as the day goes on.',
        'Beside it: how many are in, the waivers still to sign and, for owners, what was taken today. On other days: how far off the next event is.',
        'What needs you: only the things waiting for you, each with how many. Tap one to go straight to it.',
        'When nothing is waiting, it says Nothing needs you right now.',
        'Next event: the next event on the site, with its day, time and place, who is going, the spots left and the crew: how many volunteers you have confirmed, of how many the crew roles need.',
        'It refreshes by itself every minute, and when you press Refresh.'
      ],
      keywords: ['today', 'home', 'start', 'what needs you', 'to do', 'next event', 'dashboard', 'overview', 'rows', 'sky', 'sun', 'event day', 'next job', 'band'] },
    { id: 'events', title: 'How do I read Events?', go: '#events',
      steps: [
        'Events is a line in time. The sun is today: what is over stands above it, what is to come below it. On a wide screen the next event stands beside the line.',
        'Past events say who won and how many came. The latest three show; open Earlier events for the rest.',
        'The next event has its own sunset, the days to go, and four marks: Page, Flyer, Volunteers and, for owners, Reminder. A tick is ready; tap one that is not, to do it.',
        'Later events and drafts are outlined. A draft is not on the site.',
        'Tap any event to open it.'
      ],
      keywords: ['events', 'timeline', 'line', 'past events', 'earlier events', 'who won', 'how many came', 'ready', 'next event', 'later', 'drafts', 'reminder', 'list'] },
    { id: 'find-person', title: 'How do I find someone?', go: '#today',
      steps: [
        'Type in Find a person, pass code or message: at the top of Today on a phone, at the top of the page on a computer.',
        'A name, an email, a phone number or a pass code all work, with or without the dashes. Capitals and accents do not matter.',
        'Tap a person to open their sign-up on its event. A message opens in Messages; an event opens its screen.',
        'On an event\'s Sign-ups, Find looks through that event only.'
      ],
      keywords: ['find', 'search', 'look up', 'person', 'name', 'email', 'phone', 'pass code', 'code', 'who'] },
    { id: 'checkin', title: 'How do I check someone in?', go: '#events',
      steps: [
        'Open the event in Events. (Check-in on Today\'s next event opens its door screen, made for the phone at the door.)',
        'Type a few letters of their name, or the last four characters of their pass code, in Find.',
        'Open their sign-up and press Check in beside each person, or Check in all.',
        'If they still owe, press and hold how they paid under Paid, check in. Undo takes the check-in off again.'
      ],
      keywords: ['check in', 'check-in', 'checkin', 'arrive', 'door', 'pass', 'entrant', 'sign-up', 'night', 'here', 'undo all', 'mistake'] },
    { id: 'paid', title: 'How do I mark a sign-up paid?', go: '#events',
      steps: [
        'Open the event, and in Sign-ups choose Unpaid to see who still owes.',
        'Open the sign-up. Under Mark paid (or Paid, check in, if they are here), press and hold how they paid: cash, card, PayPal, Venmo, Zelle, Bitcoin or other.',
        'Keep holding until the gold has crossed the button, about a second. Let go early and nothing happens.',
        'Given the money back? Owners: Change payment, choose Refunded, then press and hold Hold to mark refunded.',
        'Payments made online through PayPal are marked paid by themselves. Only an owner can change one.',
        'Marked by mistake? Open the sign-up, then Change payment, choose Unpaid and press Save payment. It asks before it clears how they paid.'
      ],
      keywords: ['paid', 'pay', 'payment', 'owes', 'unpaid', 'cash', 'card', 'venmo', 'zelle', 'money', 'fee', 'comp', 'mistake', 'undo', 'wrong', 'hold'] },
    { id: 'email-entrants', title: 'How do I email the people signed up?', go: '#events',
      steps: [
        'Open the event. Owners see Email entrants above its sign-ups.',
        'Choose who gets it: everyone, the unpaid sign-ups, or the ones you pick.',
        'Write the subject and the message, and press Send a test to me to see it first.',
        'Press Send. It goes a few at a time while the page is open; Email, under More, shows how it went.',
        'Stop, beside a message still going, ends it there: whoever it has not gone to gets nothing.'
      ],
      keywords: ['email', 'mail', 'message', 'entrants', 'everyone', 'news', 'parking', 'weather', 'send', 'stop', 'reminder'] },
    { id: 'pass-again', title: 'How do I send someone their pass again?', go: '#events',
      steps: [
        'Find them, and open their sign-up.',
        'Under Pass email, press Email the pass again.',
        'If their address was corrected, the button says Send the pass to the new address.',
        'A pass never goes twice within a minute, so a double tap sends one.',
        'When passes are waiting to go, Today says how many, and an owner presses Send the waiting pass emails.'
      ],
      keywords: ['pass', 'resend', 'again', 'lost', 'qr', 'code', 'email', 'ticket', 'did not get', 'waiting passes'] },
    { id: 'results', title: 'How do I enter results and publish them?', go: '#events',
      steps: [
        'Open the event in Events (a past one is above today’s sun, the older ones folded in Earlier events) and choose Results.',
        'Under each challenge, press Add a result, type the name and the result, and press Save result.',
        'A result with no name shows as Unknown Athlete until someone claims it.',
        'Press Publish results to put them on the site. An owner can take them down again.',
        'To put one right, tap it, change it and save. Remove takes it out, and closes any claim on it. It asks first.',
        'A record is a result with Make it the record. An owner can also set one by hand, at the end of its challenge.'
      ],
      keywords: ['results', 'times', 'scores', 'challenge', 'publish', 'take down', 'leaderboard', 'record', 'winner', 'enter', 'add', 'change', 'wrong', 'mistake', 'remove', 'delete'] },
    { id: 'claim', title: 'How do I deal with a result claim?', go: '#messages/claims',
      steps: [
        'Claims come in when someone says a result without a name is theirs. Today shows how many wait.',
        'Open Messages and choose Claims, or the event\'s Results, where its claims are at the top.',
        'Press Assign to give the result their name. The other claims on that result close.',
        'Press Dismiss if it is not theirs. Nothing else changes.'
      ],
      keywords: ['claim', 'claims', 'unknown athlete', 'assign', 'dismiss', 'result', 'mine', 'name'] },
    { id: 'event-status', title: 'How do I open, close or mark an event past?', go: '#events',
      steps: [
        'Open the event and choose Details. Only owners can change it.',
        'Status: Draft is not on the site. Open is on the site and people can sign up. Closed is on the site, with nobody able to sign up.',
        'Past puts it with the past events once its day has come. Today offers Mark it past when an event\'s day has gone.',
        'Press Save.',
        'A draft nobody has used can be deleted: Delete this draft, at the end of its Details.'
      ],
      keywords: ['delete draft', 'delete event', 'open', 'close', 'closed', 'past', 'draft', 'status', 'publish event', 'sign-up', 'listed', 'hide event'] },
    { id: 'new-event', title: 'How do I make a new event?', go: '#new-event',
      steps: [
        'Owners: open Events and press New event.',
        'Give it a name, a date and its kind, and press Save. It starts as a draft, not on the site.',
        'Fill in the rest on its Details: times, the place, the price and the spots.',
        'With no Sunset time yet, press Use 7:52 pm, worked out for this date (it says the time for yours), or type your own.',
        'When it is ready, set its status to Open.'
      ],
      keywords: ['new event', 'add event', 'create', 'event', 'draft', 'date', 'schedule'] },
    { id: 'teammate', title: 'How do I add a teammate or reset a password?', go: '#team',
      steps: [
        'Owners: open Team, under More.',
        'To add someone, fill in Add a person and press Add to the team.',
        'To reset a password, press Reset password beside them.',
        'Either way a temporary password shows once. Give it to them; they choose their own when they sign in.'
      ],
      keywords: ['team', 'teammate', 'staff', 'owner', 'add', 'person', 'password', 'reset', 'forgot', 'sign in', 'deactivate'] },
    { id: 'messages', title: 'How do I answer a message?', go: '#messages',
      steps: [
        'Open Messages. New shows the ones nobody has read; the other choices show one kind each.',
        'Tap a message to read it. Press Reply to answer it by email from here, or use the links in it.',
        'Press Mark read, or Mark done once it is dealt with. Mark new puts it back.'
      ],
      keywords: ['message', 'messages', 'contact', 'booking', 'volunteer', 'reply', 'answer', 'read', 'done', 'new', 'inbox'] },
    { id: 'record-payment', title: 'How do I record a payment?', go: '#payments',
      steps: [
        'Owners: open Payments, under More, and press Record a payment. Anyone on the team can do it on the sign-up instead: Mark paid.',
        'Type a few letters of their name, or the end of their pass code. Only sign-ups that still owe are there.',
        'Choose how they paid. A note is kept with the payment for good, and nobody can change it: leave out phone numbers and anything private.',
        'Press and hold until the gold has crossed the button. It is always for the whole amount they owe.',
        'Its receipt opens. What was recorded is never changed or deleted: a mistake is put right on the sign-up, and both stay.'
      ],
      keywords: ['record', 'take', 'payment', 'money', 'cash', 'card', 'venmo', 'zelle', 'bitcoin', 'paid', 'add', 'hold', 'part'] },
    { id: 'find-payment', title: 'How do I find a payment?', go: '#payments',
      steps: [
        'Owners: open Payments, under More. The newest is first, and the total is what was taken, less what went back.',
        'Press a way of paying, such as Cash $220.00, to see only those. Choose an event, or this month or this year. For last month, choose All: each has its day.',
        'Tap one to open its receipt: everything paid, changed and given back on that sign-up, with who did it and when.',
        'Anyone on the team sees the same on the sign-up itself, under How this was paid.',
        'A sign-up removed since has no name there any more. Its money stays, with the end of its pass code.'
      ],
      keywords: ['payment', 'payments', 'find', 'receipt', 'who paid', 'how much', 'total', 'taken', 'history', 'cash', 'venmo', 'when', 'proof'] },
    { id: 'refund', title: 'How do I refund someone?', go: '#payments',
      steps: [
        'Owners: open Payments, under More, find the payment and tap it. Or open the sign-up itself.',
        'Paid online? Press Refund through PayPal. Choose all of it or a part, then press and hold. It goes back to the account or card that paid, and cannot be undone.',
        'On its way means PayPal has it and has not sent it yet. It changes by itself. Ask PayPal again looks now.',
        'Paid another way? Give the money back first, the way it came: bitcoin goes back from the wallet. Then press and hold Hold to record the refund: it only writes it down, for the whole amount.',
        'Refund a sign-up before you remove it: once it is gone, a refund by hand cannot be recorded.'
      ],
      keywords: ['refund', 'give back', 'money back', 'send back', 'part', 'on its way', 'return', 'cancel', 'cash', 'paypal', 'venmo', 'payment'] },
    { id: 'payments-file', title: 'How do I download the payments for the books?', go: '#payments',
      steps: [
        'Owners: open Payments, under More, and choose what you want: an event, this year, or everything.',
        'Press Download. The file opens in any spreadsheet, one line for each payment, refund and correction.',
        'Money in and money out are columns of their own. In, less Out, is the total on the screen.',
        'It holds names and pass codes, so keep it with the books. Each download is written to Activity.'
      ],
      keywords: ['download', 'csv', 'spreadsheet', 'books', 'accountant', 'tax', 'bookkeeping', 'export', 'payments', 'file'] },
    { id: 'payments', title: 'How do I deal with a payment to check?', go: '#payments',
      steps: [
        'Owners: open Payments, under More. Each one says what happened.',
        'Is the money theirs? Press Refund through PayPal beside it, or send bitcoin back from the wallet. A dispute is answered in PayPal, not here.',
        'Once it is dealt with, press Mark as dealt with. That moves no money and changes nothing on the sign-up.'
      ],
      keywords: ['paypal', 'bitcoin', 'payment', 'refund', 'dispute', 'flag', 'check', 'twice', 'short', 'reversed', 'sandbox', 'online'] },
    { id: 'paypal-ready', title: 'Is PayPal ready?', go: '#payments',
      steps: [
        'Owners: open Payments, under More. Is PayPal ready? has a line for each part. ✓ is ready, ! is missing or wrong, ? is not known yet.',
        'With something missing it lists what it waits for: where in PayPal each one is, and where in Vercel it goes. The guide says it step by step.',
        'Press Check now to ask PayPal: whether it takes the site\'s keys, and where it sends its notifications. Six times an hour at most.',
        'A key is never typed into the portal and never shown by it. If anybody asks you to, it is not us.'
      ],
      keywords: ['paypal', 'ready', 'keys', 'client id', 'secret', 'sandbox', 'live', 'webhook', 'notifications', 'check now', 'turn on', 'vercel', 'online'] },
    { id: 'bitcoin', title: 'How do I take bitcoin?', go: '#today',
      steps: [
        'On the door screen or in Sign-ups, press Bitcoin on a sign-up that owes. For a walk-up, add them with Pays later first.',
        'Show a code fills the screen: they scan it with their wallet and pay. Lightning is instant, On-chain takes about ten minutes. It marks them paid by itself.',
        'The price is held for 15 minutes. If it runs out nothing was taken: press Get a new code.',
        'They paid you already, wallet to wallet? Press and hold Already paid me.',
        'Too little came? The code asks for the rest, and an owner sees it on Payments.'
      ],
      keywords: ['bitcoin', 'btc', 'lightning', 'on-chain', 'wallet', 'sats', 'satoshis', 'code', 'invoice', 'door', 'scan', 'crypto', 'pay'] },
    { id: 'bitcoin-ready', title: 'Is Bitcoin ready?', go: '#payments',
      steps: [
        'Owners: open Payments, under More. Is Bitcoin ready? has a line for each part, and Check now asks the service. Until each is right, nobody is offered it.',
        'It also says whether the bitcoin is kept or turned into dollars.',
        'See a sample invoice opens one to show people, with made-up numbers. It is not a payment, and nothing is recorded.'
      ],
      keywords: ['bitcoin', 'ready', 'sample', 'demo', 'show', 'invoice', 'service', 'key', 'dollars', 'keep', 'turn on', 'check now'] },
    { id: 'setup', title: 'How is the site set up?', go: '#setup',
      steps: [
        'Open How the site is set up, under More.',
        'It says whether email is on, whether paying online is on and whether uploads work. For owners, Payments says how each part of PayPal stands.',
        'These are set where the site is hosted, not here. Ask an owner if one should change.'
      ],
      keywords: ['setup', 'set up', 'settings', 'email', 'off', 'on', 'paypal', 'sandbox', 'live', 'uploads', 'webhook'] },
    // Step 24: event day. The door screen opens from Today's Check-in and from an event's Sign-ups.
    { id: 'door', title: 'How do I check people in at the door?', go: '#today',
      steps: [
        'Press Check-in on Today\'s next event, or Open the door screen on any event\'s Sign-ups.',
        'Type a name, the pass code or its last four. The list narrows as you type.',
        'Tap Check in for each person, or Check in everyone. If they still owe, tap how they paid: Paid, check in. Already in? Then press and hold how they paid.',
        'With no signal, a check-in waits and shows Waiting to send. It goes by itself when the signal is back. A payment needs a signal.'
      ],
      keywords: ['door', 'check in', 'check-in', 'arrive', 'pass', 'code', 'last four', 'signal', 'offline', 'queue', 'paid', 'cash', 'event day'] },
    { id: 'scan', title: 'How do I scan a pass?', go: '#today',
      steps: [
        'On the door screen, tap Scan a pass and allow the camera.',
        'Hold the QR code from the pass email in the frame. Their sign-up opens by itself.',
        'If the camera is not allowed or there is none, type the last four of the pass code instead.'
      ],
      keywords: ['scan', 'qr', 'camera', 'pass', 'code', 'phone', 'door'] },
    { id: 'walkup', title: 'How do I add someone who turns up without signing up?', go: '#today',
      steps: [
        'On the door screen, tap Add a walk-up and fill in each person, the email for the pass, and the questions.',
        'Hand them the phone to read the waiver, tick the boxes and sign with their name.',
        'Press and hold how they paid (or tap Pays later). They are checked in and the pass is emailed.',
        'If the event is full, an owner can raise the capacity in the event\'s Details.'
      ],
      keywords: ['walk-up', 'walk up', 'walkup', 'door', 'turn up', 'no sign-up', 'waiver', 'sign', 'add', 'pay', 'full', 'capacity'] },
    { id: 'heat', title: 'How do I enter a whole heat of results?', go: '#events',
      steps: [
        'Open the event in Events, then Results, from the event\'s day.',
        'In Enter a heat, type a name, press Enter (Next on a phone), type the time or reps, press Enter again.',
        'Each row is saved by itself; a new row starts below. A row that fails says so, with Try again.',
        'Or tap Paste a list and paste lines of name, time. Check the rows, then save them.'
      ],
      keywords: ['results', 'heat', 'times', 'reps', 'enter', 'paste', 'list', 'spreadsheet', 'fast'] },
    // Step 25: sign-ups. The waitlist, the team's notes and a new event made from an earlier one.
    { id: 'waitlist', title: 'How do I offer a spot to someone on the waitlist?', go: '#events',
      steps: [
        'When an event is full, people can join its waitlist on the site. Today says when a spot is free and someone waits.',
        'Open the event and choose Waitlist. The top line says how many spots are free and how many wait.',
        'Tick the people to offer a spot, in the order they joined, and press Offer a spot. Each gets an email with a link to sign up.',
        'When they sign up with that address, they show as Signed up. Remove takes someone off; Undo puts them back.'
      ],
      keywords: ['waitlist', 'wait list', 'waiting', 'full', 'spot', 'offer', 'free', 'sold out', 'capacity', 'remove', 'export'] },
    { id: 'team-note', title: 'How do I leave a note on a sign-up?', go: '#events',
      steps: [
        'Open the sign-up on its event, or find the person and tap them.',
        'Type in Team note (500 characters at most) and press Save note. Empty it and save to take it away.',
        'Only the team sees it: it is never emailed, never on the site. The list marks the sign-up Note, and the door screen shows it.',
        'Find on Today finds the words of a note too.'
      ],
      keywords: ['note', 'notes', 'team note', 'comment', 'remember', 'allergy', 'ramp', 'access', 'sign-up', 'private'] },
    { id: 'event-from', title: 'How do I make a new event from an earlier one?', go: '#events',
      steps: [
        'Owners: open the earlier event, choose Details and press Make a new event from this one.',
        'Its name, times, place, kind, prices, spots, host details, challenges and running order are copied.',
        'Pick the new date and press Save. It starts as a draft, with no sign-ups, results, photos or messages.',
        'Check its Details, then set its status to Open.'
      ],
      keywords: ['copy', 'duplicate', 'new event', 'again', 'repeat', 'earlier', 'same', 'template', 'next month', 'clone'] },
    // step 40: flyers
    { id: 'flyer', title: 'How do I put a flyer on an event?', go: '#events',
      steps: [
        'Open the event in Events, then Photos. In Flyers, press Upload a flyer and pick the picture. An event has up to three.',
        'A PDF is not taken: save it as a picture (JPEG or PNG), or take a screenshot of it.',
        'Write what the flyer says: the event, the date, the time and the price. Then turn on Show on the site.',
        'The event\'s card shows the first one, and See the flyer opens them all, to download or share. Up and Down change the order.',
        'Use as a flyer, under a photo already on the event, makes that photo one. Not a flyer removes it from the flyers, back to the photos. Once it has been on the site only an owner can delete it.',
        'A preview of the site shares its photos with the live site: a flyer you show there is on the live site too, if the event is.'
      ],
      keywords: ['flyer', 'flier', 'poster', 'pdf', 'picture', 'download', 'share', 'event', 'no flyer yet', 'add', 'upload', 'write', 'change'] },
    // step 41: the winners' episode
    { id: 'episode', title: 'How do I add the winners’ podcast episode?', go: '#events',
      steps: [
        'Open the event in Events (a past one is above today’s sun, the older ones folded in Earlier events), then Results. The winners’ episode is under the results.',
        'Type the episode’s title and paste its link from YouTube, Spotify, Apple Podcasts or Buzzsprout. Press Save episode.',
        'On an Apple Podcasts link the part that names the episode is taken off, so it opens the show. The other three open the episode.',
        'Once the event’s results are published, the board has Listen to the winners and a mark beside each winner’s name, and the home page’s Podcast section lists the episode.',
        'To change it, type over it and save. Remove takes it off the site; the episode itself stays where it is.',
        'A preview of the site shares its events with the live site: an episode saved there is on the live site too, if the event is.'
      ],
      keywords: ['podcast', 'episode', 'winners', 'listen', 'spotify', 'apple', 'youtube', 'buzzsprout', 'headphones', 'link', 'interview', 'show', 'change', 'delete'] },
    // step 26: messages and volunteers
    { id: 'reply', title: 'How do I answer a message by email?', go: '#messages',
      steps: [
        'Open the message in Messages and press Reply. A result claim has no Reply.',
        'The subject is filled in. Write the reply in plain text: a web address starting with https:// becomes a link.',
        'Press Send reply. It goes to that message\'s address only, from the team\'s address, signed with your name.',
        'The reply shows under the message, with who sent it and when. Their answer comes back to the team inbox.'
      ],
      keywords: ['reply', 'answer', 'respond', 'email back', 'write back', 'thread'] },
    { id: 'hand', title: 'How do I hand a message to a teammate?', go: '#messages/mine',
      steps: [
        'Open the message, press Hand to…, choose who, then Hand over. Take it hands it to you.',
        'The message says who has it, who handed it to them and when. Nobody is emailed.',
        'Messages handed to you are under Mine, and Today counts them.',
        'Choose Nobody to hand it back to the whole team.'
      ],
      keywords: ['hand', 'assign', 'teammate', 'take it', 'mine', 'delegate', 'who has it'] },
    { id: 'bookings', title: 'How do I mark a booking request booked?', go: '#bookings',
      steps: [
        'Open the request in Messages, under Bookings. Under Stage, choose Talking while you agree it.',
        'Choose Booked, then the day and the start time: it lasts an hour. The price is optional.',
        'Press Book it. Bookings, under Events, lists the booked ones still to come, soonest first.',
        'Not booked closes it without a booking.'
      ],
      keywords: ['booking', 'book', 'stage', 'talking', 'booked', 'not booked', 'school', 'gym', 'birthday', 'party', 'calendar'] },
    { id: 'volunteers', title: 'How do I confirm volunteers?', go: '#events',
      steps: [
        'Open the event in Events, then its Volunteers.',
        'Every offer is listed under its role. Tap Confirmed or Not needed; the counts at the top follow.',
        'Reply answers one volunteer. Owners can Email the volunteers: the confirmed ones, or everyone who offered.',
        'The site goes on counting every offer.'
      ],
      keywords: ['volunteer', 'volunteers', 'confirm', 'role', 'timers', 'helpers', 'email the volunteers', 'offer'] },
    // step 27
    { id: 'numbers', title: 'How do I see how sign-ups are going?', go: '#numbers',
      steps: [
        'Open More, then Numbers. It opens on the next event; choose another under Event.',
        'The chart shows people signed up each day and the total so far. Show as a table gives the same numbers.',
        'Under the chart, the number that changed most since the last event comes first, and says by how much.',
        'Compare with past events lays up to three past events over this one, by days before each event.',
        'Walk-ups are counted apart. Owners also see how people paid, who came back, and Download the numbers, a file for a spreadsheet.'
      ],
      keywords: ['numbers', 'stats', 'statistics', 'chart', 'graph', 'how many', 'sign-ups', 'totals', 'compare', 'report', 'returning', 'csv', 'spreadsheet', 'download'] },
    { id: 'activity', title: 'How do I see what the team did?', go: '#activity',
      steps: [
        'Open More, then Activity (owners). The newest is first, 50 at a time; Show older goes further back.',
        'Choose a person, an event or a kind to see only those.',
        'It names the team member and the event, never anyone who signed up.'
      ],
      keywords: ['activity', 'history', 'log', 'audit', 'who did', 'what happened', 'changes', 'team'] }
  ];
  var ALL = PORTAL.concat(TOPICS);

  // Which topic a group's "?" opens. Anything not listed opens the words topic.
  var GROUPS = { search: 'find', arrange: 'arrange', history: 'undo', banner: 'banner', look: 'look', media: 'places', 'list-social': 'social', 'list-sponsors': 'sponsors', 'section-podcast': 'podcast', 'list-podcast': 'podcast', 'window-signup': 'waiver' };
  // The topics a newcomer's card offers.
  var FIRST = ['words', 'phone', 'publish'];

  var MARKS = /[̀-ͯ]/g;
  // Capitals, accents and curly quotes: a phone's keyboard types winners’, a computer's winners'.
  function fold(s) { return String(s == null ? '' : s).normalize('NFD').replace(MARKS, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').toLowerCase().replace(/\s+/g, ' ').trim(); }

  function byId(id) { return ALL.filter(function (t) { return t.id === id; })[0] || null; }
  function topicFor(groupId) {
    var g = String(groupId || '');
    if (GROUPS[g]) return byId(GROUPS[g]);
    if (/^form-/.test(g)) return byId('questions');
    if (/^lib-/.test(g)) return byId('add');
    return byId('words');
  }

  // The topics that match every word of q, in title, keywords and steps, ignoring capitals, accents, curly quotes and
  // the marks around a word: those whose title has them all first, then title or keywords, then the rest, each in the
  // topics' order. An empty q answers every topic.
  // scope: 'all' searches the portal's topics and Editor Mode's (the help screen); otherwise Editor Mode's only.
  function search(q, scope) {
    var list = scope === 'all' ? ALL : TOPICS;
    var words = fold(q).split(' ').map(function (w) { return w.replace(/^["'(]+|["'?!.,;:)]+$/g, ''); }).filter(Boolean);
    if (!words.length) return list.slice();
    var scored = [];
    list.forEach(function (t, i) {
      var title = fold(t.title), keys = fold(t.keywords.join(' | ')), steps = fold(t.steps.join(' '));
      var score = 0;
      for (var w = 0; w < words.length; w++) {
        var x = words[w];
        if (title.indexOf(x) >= 0) score += 3;
        else if (keys.indexOf(x) >= 0) score += 2;
        else if (steps.indexOf(x) >= 0) score += 1;
        else return;
      }
      scored.push({ t: t, s: score === words.length * 3 ? 2 : score >= words.length * 2 ? 1 : 0, i: i });
    });
    scored.sort(function (a, b) { return b.s - a.s || a.i - b.i; });
    return scored.map(function (x) { return x.t; });
  }

  root.SCHELP = { topics: TOPICS, portal: PORTAL, all: ALL, byId: byId, topicFor: topicFor, search: search, fold: fold, FIRST: FIRST, GROUPS: GROUPS };
})(typeof window !== 'undefined' ? window : globalThis);
