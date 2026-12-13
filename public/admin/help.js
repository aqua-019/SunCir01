/* Editor Mode's help (step 16): "Help: how do I…". The topics as data, and their search, pure (window.SCHELP); the panel
   that shows them is editor-help.js (SCEDITHELP). Portal words: none of this is in the site document, and nothing here
   reaches the public site.

   Each topic: { id, title (the question), steps (2 to 6 short lines), go (the Editor or portal address "Take me there"
   opens), keywords }. groups says which topic a group's "?" opens. A classic script, loaded before editor-help.js. */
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
        'Open the Media tab and press Upload. On a phone, pick from your photos.',
        'Write its alt text: what the photo shows, for people who cannot see it. A photo needs it before it can go on the site; a video needs a caption.',
        'Press Show on the site. New uploads stay hidden until then.',
        'To replace one, upload the new one, put it in the old one\'s place, then hide or delete the old one.'
      ],
      keywords: ['photo', 'picture', 'image', 'upload', 'video', 'alt text', 'replace', 'caption', 'media', 'logo'] },
    { id: 'places', title: 'How do I choose the home strip, the reel and the drone video?', go: '#media/home',
      steps: [
        'Photos and video, in the outline, shows what the home strip, the reel and the drone video use now.',
        'Press Change: the Media tab opens at that place.',
        'Put four photos in the home strip, left to right, and choose one video each for the reel and the drone line.',
        'These change the site as soon as you place them: they are not part of the draft.'
      ],
      keywords: ['home strip', 'reel', 'drone', 'recap', 'video', 'gallery', 'order', 'photos', 'slot'] },
    { id: 'arrange', title: 'How do I move, hide or show a section, or show it on phones or computers only?', go: '#editor/arrange',
      steps: [
        'Open Arrange the home page.',
        'Move up and Move down change a section\'s place. On a computer you can also drag it.',
        'Show: Everywhere, Phones only, Computers only or Hidden. The top always shows, first.',
        'Layout changes how a section is laid out. Moving sections and layouts are on a tablet or computer.'
      ],
      keywords: ['move', 'order', 'reorder', 'hide', 'hidden', 'show', 'phone', 'computer', 'mobile', 'desktop', 'layout', 'arrange', 'section'] },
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
    { id: 'look', title: 'How do I change the look?', go: '#editor/look',
      steps: [
        'Open Look.',
        'Choose one of the four themes. Start Line is the approved look.',
        'Turn motion, particle water or sound off if you need to.',
        'The preview shows the new look. It goes live when you publish.'
      ],
      keywords: ['theme', 'look', 'colour', 'color', 'style', 'dark', 'contrast', 'motion', 'animation', 'water', 'sound', 'design'] },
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
    { id: 'elsewhere', title: 'What can\'t I change here, and where do I change it?', go: '#overview',
      steps: [
        'Prices, dates and spots: the event\'s Details, from the overview.',
        'Results: the event\'s Results.',
        'Photo captions and alt text: the Media tab.',
        'The core sign-up fields (the names, adult or youth, email, phone and the waiver box) and the portal itself cannot be changed.'
      ],
      keywords: ['price', 'fee', 'cost', 'date', 'time', 'spots', 'capacity', 'results', 'caption', 'alt text', 'portal', 'sign-up fields', 'cannot', 'can\'t', 'event'] }
  ];

  // Which topic a group's "?" opens. Anything not listed opens the words topic.
  var GROUPS = { search: 'find', arrange: 'arrange', history: 'undo', banner: 'banner', look: 'look', media: 'places', 'window-signup': 'waiver' };
  // The topics a newcomer's card offers.
  var FIRST = ['words', 'phone', 'publish'];

  var MARKS = /[̀-ͯ]/g;
  function fold(s) { return String(s == null ? '' : s).normalize('NFD').replace(MARKS, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  function byId(id) { return TOPICS.filter(function (t) { return t.id === id; })[0] || null; }
  function topicFor(groupId) {
    var g = String(groupId || '');
    if (GROUPS[g]) return byId(GROUPS[g]);
    if (/^form-/.test(g)) return byId('questions');
    if (/^lib-/.test(g)) return byId('add');
    return byId('words');
  }

  // The topics that match every word of q, in title, keywords and steps, capitals and accents ignored: those whose
  // title or keywords match first, then the rest, each in the topics' order. An empty q answers every topic.
  function search(q) {
    var words = fold(q).split(' ').filter(Boolean);
    if (!words.length) return TOPICS.slice();
    var scored = [];
    TOPICS.forEach(function (t, i) {
      var title = fold(t.title), keys = fold(t.keywords.join(' | ')), steps = fold(t.steps.join(' '));
      var score = 0;
      for (var w = 0; w < words.length; w++) {
        var x = words[w];
        if (title.indexOf(x) >= 0) score += 3;
        else if (keys.indexOf(x) >= 0) score += 2;
        else if (steps.indexOf(x) >= 0) score += 1;
        else return;
      }
      scored.push({ t: t, s: score >= words.length * 2 ? 1 : 0, i: i });
    });
    scored.sort(function (a, b) { return b.s - a.s || a.i - b.i; });
    return scored.map(function (x) { return x.t; });
  }

  root.SCHELP = { topics: TOPICS, byId: byId, topicFor: topicFor, search: search, fold: fold, FIRST: FIRST, GROUPS: GROUPS };
})(typeof window !== 'undefined' ? window : globalThis);
