/* Sunset Circuit mockup data, round 2.
   REAL (read from sunset-circuit.com on 7 Dec 2026): every result and record, the photos, the reel, the logo,
     the venue address, the rules-page wording behind the FAQ, 8 races / 47 athletes.
   FROM SASHA'S EMAIL: Dec 19, the volunteer roles, the four booking audiences.
   FROM THE DEC 8 CALL: Tampa is Sat Apr 10, 2027 (was Feb 24). The prize is a flat $100, with no prize pool.
     Every booked Circuit is 60 minutes. Photo permission is its own acknowledgement at the waiver step.
   SAMPLE (labelled in the UI): every price and start time, how many volunteers each role needs,
     booking prices and the points rule.
   The page lists events, headcounts and volunteer counts from GET /api/events. The events here are only the fallback
   when that cannot be reached, and they carry no headcounts.
   From step 11 this file holds only fallbacks and shared constants: the events, the Dec 19 running order, the
   challenges (kept equal to lib/challenges.js and public/rules.js by a test), the past results, the records, the
   photos, the gallery and the reel. Every word the page shows, and the FAQ, offers, extras, roles, prize and the
   rest, are in the site document (lib/site/default.js), read through window.SCSITE. */
window.SC = (function () {
  var M = 'media/';
  var events = [
    { id: 'dec19', name: 'December Circuit', iso: '2026-12-19', dow: 'Sat', md: 'Dec 19', bucket: 'This month',
      place: 'Oceanfront Park', addr: '429 1st St S', city: 'Jacksonville Beach, FL', sunset: '5:29 pm', kind: 'public',
      paid: true, fee: { Adult: 20, Youth: 10 }, checkin: '3:30 pm', start: '4:00 pm', cap: 80 },
    /* Sunset in Tampa on Apr 10, 2027 is 7:52 pm EDT (NOAA solar calculation). Check-in and start are samples set around it. */
    { id: 'tampa', name: 'Tampa Circuit', iso: '2027-04-10', dow: 'Sat', md: 'Apr 10', bucket: 'April',
      place: 'Venue to confirm', addr: '', city: 'Tampa, FL', sunset: '7:52 pm', kind: 'hosted',
      paid: false, fee: { Adult: 0, Youth: 0 }, host: { fee: 1800, upTo: 150 }, checkin: '6:30 pm', start: '7:00 pm', cap: 150 }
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
  /* Photos taken from the current site's own gallery and home page. Dates as the site labels them. */
  /* thumb: the 640 px copy in media/thumbs/ (step 17), for tiles; the viewer opens src. */
  var P = function (f, w, h, alt, cap, when, pos) { return { src: M + f + '.jpg', thumb: M + 'thumbs/' + f + '.jpg', w: w, h: h, alt: alt, cap: cap, when: when, pos: pos }; };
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
  return { events: events, schedule: schedule, scheduleEvent: 'dec19', challenges: challenges, past: past, records: records,
           photos: photos, gallery: gallery, videos: videos };
})();
