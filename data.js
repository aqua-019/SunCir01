/* Sunset Circuit mockup data, round 2.
   REAL (read from sunset-circuit.com on 7 Dec 2026): every result and record, the photos, the reel, the logo,
     the venue address, the rules-page wording behind the FAQ, 8 races / 47 athletes.
   FROM SASHA'S EMAIL: Dec 19, the volunteer roles, the four booking audiences.
   FROM THE DEC 8 CALL: Tampa is Sat Apr 10, 2027 (was Feb 24). The prize is a flat $100, with no prize pool.
     Every booked Circuit is 60 minutes. Photo permission is its own acknowledgement at the waiver step.
   SAMPLE (labelled in the UI): Dec 17 as an event, every price, start time, headcount, volunteer count,
     booking price and the points rule. */
window.SC = (function () {
  var M = 'media/';
  var PRIZE = 100;        /* flat prize in USD, set on the Dec 8 call */
  var CIRCUIT_MINS = 60;  /* a booked Circuit is always this long, for every audience */
  var events = [
    { id: 'dec17', name: 'Community Circuit', iso: '2026-12-17', dow: 'Thu', md: 'Dec 17', bucket: 'This month', isNew: true,
      place: 'Oceanfront Park', addr: '429 1st St S', city: 'Jacksonville Beach, FL', sunset: '5:28 pm', kind: 'public',
      paid: false, fee: { Adult: 0, Youth: 0 }, checkin: '4:00 pm', start: '4:30 pm', cap: 60, booked: { Adult: 14, Youth: 9 } },
    { id: 'dec19', name: 'December Circuit', iso: '2026-12-19', dow: 'Sat', md: 'Dec 19', bucket: 'This month',
      place: 'Oceanfront Park', addr: '429 1st St S', city: 'Jacksonville Beach, FL', sunset: '5:29 pm', kind: 'public',
      paid: true, fee: { Adult: 20, Youth: 10 }, checkin: '3:30 pm', start: '4:00 pm', cap: 80, booked: { Adult: 29, Youth: 17 } },
    /* Sunset in Tampa on Apr 10, 2027 is 7:52 pm EDT (NOAA solar calculation). Check-in and start are samples set around it. */
    { id: 'tampa', name: 'Tampa Circuit', iso: '2027-04-10', dow: 'Sat', md: 'Apr 10', bucket: 'April',
      place: 'Venue to confirm', addr: '', city: 'Tampa, FL', sunset: '7:52 pm', kind: 'hosted',
      paid: false, fee: { Adult: 0, Youth: 0 }, host: { fee: 1800, upTo: 150 }, checkin: '6:30 pm', start: '7:00 pm', cap: 150, booked: { Adult: 0, Youth: 0 } }
  ];
  var schedule = [
    ['3:30', 'Check-in opens', 'Show your pass, collect a bib'],
    ['3:50', 'Welcome and warm-up', 'Everyone together on the sand'],
    ['4:00', '400m Run', 'Heats by division, timed at the line'],
    ['4:20', 'Pushups', 'A volunteer counts every rep'],
    ['4:35', 'Squat Jumps', 'A volunteer counts every rep'],
    ['4:50', 'Plank', 'Longest hold wins'],
    ['5:05', 'Kickball and stretch circle', 'Coached games for kids, a guided stretch for adults'],
    ['5:20', 'Awards and podium photos', 'Top three in each division'],
    ['5:29', 'Sunset', 'Intention circle and sound bath'],
    ['5:45', 'Group photo', 'Then the social']
  ];
  var challenges = {
    run:     { name: '400m Run',    short: '400m',   unit: 'time', best: 'low' },
    pushups: { name: 'Pushups',     short: 'Pushups', unit: 'reps', best: 'high' },
    squats:  { name: 'Squat Jumps', short: 'Squats',  unit: 'reps', best: 'high' },
    plank:   { name: 'Plank',       short: 'Plank',   unit: 'time', best: 'high' }
  };
  /* A third value on a row marks it: 'unknown' is the unclaimed result that sits on the live Oct 14 board. */
  var past = {
    oct14: { tab: 'Oct 14', label: 'Oct 14, 2026', title: 'October Circuit', order: ['squats', 'pushups', 'plank'], photos: [], r: {
      squats:  [['Ben S.', 55], ['Unknown Athlete', 52, 'unknown'], ['Hampus S.', 47], ['Trey', 46], ['Nate', 38], ['Sean', 34], ['Shaun', 26], ['Octavier', 23], ['Louis', 21]],
      pushups: [['Shaun', 82], ['Trey', 58], ['Sean', 49], ['Ben S.', 46], ['Octavier', 45], ['Nate', 40], ['Louis', 39], ['Mark', 37], ['Hampus S.', 36]],
      plank:   [['Trey', '3:43'], ['Sean', '3:33'], ['Hampus S.', '3:27'], ['Octavier', '2:23'], ['Louis', '2:21'], ['Ben S.', '1:47'], ['Nate', '1:35']] } },
    sep12: { tab: 'Sep 12', label: 'Sep 12, 2026', title: 'September Circuit', order: ['run', 'pushups', 'plank'], photos: ['sep12-plank'], video: 'reel', r: {
      run:     [['David H.', '1:18'], ['Spencer', '1:22'], ['Jordan A.', '1:26'], ['August', '1:56'], ['Sasha H.', '1:57'], ['Alastair', '2:06'], ['Naomi', '2:07'], ['Lachlan C.', '2:13'], ['Breana', '2:14'], ['Cam', '2:17']],
      pushups: [['Jordan A.', 53], ['David H.', 33]],
      plank:   [['Jordan A.', '2:43'], ['David H.', '2:30'], ['Cam', '2:10'], ['August', '1:45']] } },
    apr5: { tab: 'Apr 5', label: 'Apr 5, 2026', title: 'April Circuit', order: ['run'], photos: [], r: {
      run: [['David H.', '1:17'], ['Cole', '1:22'], ['Michael', '1:38'], ['Lexi', '1:48'], ['Leo', '1:50'], ['Carley', '1:51'], ['Sasha H.', '1:52']] } },
    feb22: { tab: 'Feb 22', label: 'Feb 22, 2026', title: 'February Circuit', order: ['run'], photos: ['a20', 'a13', 'a25', 'a01'], r: {
      run: [['David H.', '1:22'], ['Olivia', '1:37'], ['Thomas C.', '1:40'], ['Eric', '1:44'], ['Allie T.', '1:52'], ['Sasha H.', '1:53'], ['Cameron C.', '2:43']] } }
  };
  var records = [
    { c: 'run', who: 'David H.', v: '1:06', when: 'Nov 9, 2025' },
    { c: 'pushups', who: 'Shaun', v: '82', when: 'Oct 14, 2026' },
    { c: 'squats', who: 'Ben S.', v: '55', when: 'Oct 14, 2026' },
    { c: 'plank', who: 'Trey', v: '3:43', when: 'Oct 14, 2026' }
  ];
  var evening = [
    ['The Circuit', '400m sprint, pushups, squat jumps and a plank. Every result is timed, counted and scored.'],
    ['Kickball', 'Coached games for the kids after the races.'],
    ['Stretch Circle', 'Cool down together with guided stretching.'],
    ['Intention Circle', 'Share the intentions you want the community to hold with you.'],
    ['Sound Bath', 'Meditative sounds as the sun sets.'],
    ['Podium Photos', 'Medals, a crate podium and a photo you will want to share.']
  ];
  var roles = [
    { id: 'timers',  name: 'Timers',       what: 'Run a stopwatch at the 400m finish line.', need: 4 },
    { id: 'reps',    name: 'Rep counters', what: 'Count pushups and squat jumps, call the plank.', need: 6 },
    { id: 'checkin', name: 'Check-in',     what: 'Scan passes and hand out bibs as people arrive.', need: 2 },
    { id: 'setup',   name: 'Setup',        what: 'Lay out the course and stations before the start.', need: 4 },
    { id: 'dj',      name: 'DJ or emcee',  what: 'Run the music and call the heats.', need: 1 }
  ];
  var filled = { dec17: [1, 2, 1, 2, 0], dec19: [3, 4, 2, 3, 1], tampa: [0, 0, 0, 0, 0] };
  var offers = [
    { id: 'school', name: 'Schools', line: 'A field day where every kid gets a score to beat next time.', base: 950, incl: 120 },
    { id: 'gym', name: 'Gyms', line: 'A member challenge night with a leaderboard on the wall by morning.', base: 750, incl: 60 },
    { id: 'conference', name: 'Conferences', line: 'A sunrise or sunset session that gets attendees out of their chairs.', base: 1800, incl: 150 },
    { id: 'birthday', name: 'Birthday parties', line: 'A party where the guests run, jump and leave with a podium photo.', base: 350, incl: 20 }
  ];
  var extras = [
    { id: 'dj', name: 'DJ or emcee', price: 250 }, { id: 'drone', name: 'Drone recap video', price: 300 },
    { id: 'photo', name: 'Podium photographer', price: 200 }, { id: 'medals', name: 'Medals and podium kit', price: 120 },
    { id: 'bath', name: 'Sound bath cooldown', price: 150 }, { id: 'tees', name: 'Event T-shirts', price: 14, each: true }
  ];
  /* Photos taken from the current site's own gallery and home page. Dates as the site labels them. */
  var P = function (f, w, h, alt, cap, when, pos) { return { src: M + f + '.jpg', w: w, h: h, alt: alt, cap: cap, when: when, pos: pos }; };
  var photos = {
    'sep12-plank': P('sep12-plank', 960, 1280, 'Kids and adults holding a plank on the sand as the sun sets', 'Plank challenge at sunset', 'Sep 12, 2026', '50% 24%'),
    c31: P('c31', 1280, 853, 'Two men sprinting along the shoreline at dusk', 'The 400m, flat out', 'Jan 2026'),
    c29: P('c29', 1280, 853, 'A woman and two children running across the sand', 'Kids run too', 'Jan 2026'),
    c34: P('c34', 1280, 853, 'About fifteen people of all ages lined up on the beach at dusk', 'Everyone who came', 'Jan 2026'),
    c42: P('c42', 1280, 853, 'A man holding up a prize card beside a smiling woman', 'Winners', 'Jan 2026'),
    b03: P('b03', 1280, 960, 'A large group of adults and children posing on the beach', 'Group photo', '2026'),
    a20: P('a20', 1280, 960, 'Thirteen people wearing medals lined up by the water', 'Medals all round', 'Feb 22, 2026'),
    a13: P('a13', 960, 1280, 'Three athletes on and beside a crate podium on the sand', 'The crate podium', 'Feb 22, 2026', '50% 42%'),
    a25: P('a25', 960, 1280, 'A woman standing on the crate podium wearing a medal', 'First place', 'Feb 22, 2026', '50% 42%'),
    a01: P('a01', 1280, 853, 'People gathering on the beach before the start', 'Before the start', 'Feb 22, 2026'),
    's7-ocean': P('s7-ocean', 960, 1280, 'A child running into the shallows under a cloudy sky', 'Straight into the water', 'Sept 7, 2025', '50% 55%'),
    's7-podium': P('s7-podium', 960, 1280, 'Two women celebrating with medals in the park', 'Victory podium', 'Sept 7, 2025', '50% 38%'),
    's7-winners': P('s7-winners', 960, 1280, 'Three women celebrating on the sand', 'Winners celebration', 'Sept 7, 2025', '50% 62%'),
    's7-sasha': P('s7-sasha', 815, 1280, 'Sasha balancing on one leg at the water line', 'Sasha, organizer', 'Sept 7, 2025', '50% 55%'),
    's7-groupbeach': P('s7-groupbeach', 1280, 960, 'Three women smiling for a selfie, one in a Sunset Circuit top', 'On the beach', 'Sept 7, 2025')
  };
  var gallery = ['sep12-plank', 'c31', 'c34', 's7-winners', 'a20', 'c29', 's7-podium', 'b03', 'c42', 's7-ocean'];
  var videos = {
    reel: { title: 'Start line to sprint', note: 'From the promo reel on the current site. 12 seconds, muted.', src: M + 'reel.mp4', poster: M + 'reel-poster.jpg', w: 928, h: 604 },
    drone: { title: 'Drone recap', note: 'No drone footage on the current site yet. A generated shoreline holds the slot.', src: null }
  };
  var checkin = [['The Okafor family', 4], ['M. Castillo', 1], ['Sunrise Gym crew', 6], ['The Nguyen family', 3], ['D. Hart', 1], ['The Bello family', 5]];
  /* FAQ. s = where the answer comes from: site (wording on the live site today), new (how this design works),
     sample (a number assumed for the demo), ask (the team has to decide), call (decided on the Dec 8 call). */
  var faq = [
    { g: 'Before you come', q: [
      ['What is Sunset Circuit?', 'A monthly fitness challenge on the sand at Jacksonville Beach, for kids and adults. You run 400 meters, then take on pushups, squat jumps and a plank. Each result is timed or counted, and the scores add up to an overall standing.', 'site'],
      ['Do I have to be fit to join?', 'No. The current site says it plainly: everyone is welcome and the event is built for all fitness levels. Walk the 400 if you like. Your score is yours to beat next month.', 'site'],
      ['Can my kids take part?', 'Yes. Kids compete in the Youth division and there are coached kickball games after the races. One adult can register the whole family and sign the waiver for each child.', 'new'],
      ['Where is it, and where do I park?', 'Oceanfront Park, 429 1st St S, Jacksonville Beach, FL 32250. Street parking is free along 1st Street and the nearby residential streets, so arrive early for the best spots. The course is set up on the sand.', 'site'],
      ['What should I wear and bring?', 'Athletic clothes and footwear you can run in on sand. Bring water. Your check-in pass is on your phone.', 'site']
    ] },
    { g: 'On the day', q: [
      ['When should I arrive?', 'At least 30 minutes before the start, so check-in is done before the first heat. For Dec 19 that means check-in from 3:30 pm for a 4:00 pm start.', 'sample'],
      ['How does check-in work?', 'Show the pass you got when you registered. One scan checks in everyone on that sign-up, kids included.', 'new'],
      ['What happens across the evening?', 'The four challenges first, then kickball for the kids and a stretch circle for adults, awards and podium photos, and an intention circle with a sound bath as the sun goes down.', 'site'],
      ['What if the weather turns?', 'If an event is cancelled for weather you get a full refund or a transfer to the next event. That is the wording on the rules page. The waiver page currently says the opposite, so the team needs to pick one.', 'ask']
    ] },
    { g: 'Cost, prizes and results', q: [
      ['What does it cost?', 'It depends on the event, and the full price shows before you start. Free events ask for an email and nothing else. For Dec 19 the demo uses $20 for adults and $10 for youth.', 'sample'],
      ['Is there prize money?', 'Yes. The prize is a flat $' + PRIZE + '.', 'call'],
      ['How is the overall standing worked out?', 'Each challenge gives points by finishing place, and the points add up. The demo uses 10 for first and one fewer for each place after that.', 'sample'],
      ['My result is missing or under the wrong name.', 'Tap Claim on any result marked unclaimed, add your name, and staff confirm it. Timing disputes go to the organizers within one hour of results being posted.', 'new'],
      ['Where do results, photos and video go?', 'Each event gets one page: results for every challenge, the points and standings, the photos and the recap video from that evening.', 'new']
    ] },
    { g: 'Photos, privacy and getting involved', q: [
      ['Will my photo be posted?', 'Only with your permission. When you sign the waiver there is a separate box that gives permission for photos and video taken at the event to be used on the Sunset Circuit website and social media. Leave it unticked and you have not given permission. You can also tell the team about a privacy concern right there.', 'call'],
      ['What do you do with my email?', 'It is used to send your pass and day-of changes for the event you signed up for. Future dates and results are a separate box, left unticked unless you tick it.', 'new'],
      ['Can I book the Circuit for my own group?', 'Yes. Schools, gyms, conferences and birthday parties can see what is included and ask for a quote. Every booking is one ' + CIRCUIT_MINS + '-minute Circuit. The host can pay one flat fee so guests register free, or guests can pay an entry fee.', 'new'],
      ['How do I volunteer?', 'Pick a role for a specific event: timer, rep counter, check-in, setup, or DJ and emcee. Each role shows how many spots are left.', 'new'],
      ['Do I need bitcoin?', 'No. Sunset Circuit began as a bitcoin-themed beach sprint and prizes are still paid in bitcoin, but you can register and pay without it.', 'site']
    ] }
  ];
  /* What the live site shows today, and what each mockup shows instead. */
  var fixes = [
    ['The footer and the Events page both link to an FAQ, and /faq returns Not Found.', 'A full FAQ, written from the rules, event and registration copy already on the site.', 'faq'],
    ['Events says "No upcoming events found" and the home page says "Next Event TBA".', 'Thu Dec 17, Sat Dec 19 and Tampa Apr 10 are listed and open for sign-up.', 'events'],
    ['The Oct 14 squat-jump board lists "Unknown Athlete" in second place with 52.', 'The row is flagged as unclaimed. Anyone can claim it, staff confirm, and the standings recount.', 'results'],
    ['Names on the leaderboard print with a stray full stop, such as "Spencer .".', 'Names print clean, with a last initial only where one was entered.', 'results'],
    ['"Current Leaders" on the home page shows the same athlete four times.', 'Records show one best mark per challenge, and standings list each athlete once.', 'results'],
    ['The headline still reads "The Bitcoin Race, Jacksonville Beach\'s Monthly 400m Sprint".', 'Fitness and community lead. Four challenges are named. Bitcoin stays as the prize and a line in the footer.', 'top'],
    ['Registration shows a $30 fee split with TABConf, left over from October.', 'Each event carries its own price, shown in full before you start.', 'events'],
    ['The waiver in the sign-up is the Atlanta one, and it asks every signer to be 18 or older.', 'A waiver slot per event, with a guardian signature for each child.', 'events'],
    ['Badges promise "Instant confirmation" while payment is checked by hand within 24 hours.', 'Free sign-ups confirm at once. The paid step says plainly what happens and when.', 'events'],
    ['The rules page offers a weather refund and the waiver page says no refunds.', 'One answer in the FAQ, marked for the team to confirm.', 'faq'],
    ['Eleven navigation items, wrapping to two lines on a tablet. Several lead to empty pages (Merch, tour dates).', 'Five destinations. Pages with nothing on them yet stay out of the menu.', 'top'],
    ['Updates sign-up sends people away to a Constant Contact page.', 'Email is captured on the page, with updates as a separate opt-in.', 'events'],
    ['White text on the coral buttons measures 2.89 to 1.', 'Dark ink on coral measures 5.95 to 1.', 'top'],
    ['Results are taken down by hand: the gallery includes a photo of a notebook page of times.', 'Staff post a result from a phone and the standings update on the spot.', 'team'],
    ['The home page video is a 45-second talking clip, not event footage.', 'The shoreline and the start-line reel lead. Drone footage has a named slot.', 'watch']
  ];
  return { events: events, schedule: schedule, challenges: challenges, past: past, records: records, evening: evening, roles: roles, filled: filled,
           offers: offers, extras: extras, photos: photos, gallery: gallery, videos: videos, checkin: checkin, faq: faq, fixes: fixes,
           stats: { races: 8, athletes: 47 }, prize: PRIZE, circuitMins: CIRCUIT_MINS };
})();
