# Step 39: the social links, and sponsors by month

The groups are one tap away: the Facebook group, the Meetup group, Linktree and Instagram, in the footer and at the foot of
the phone menu. The sponsors are one list for the site, by the old site's tiers and by month, shown in the Sponsors section
and on the events they support. The team keeps both lists in Editor Mode. Schema 8: [../../site-document.md](../../site-document.md),
"Schema 8 (step 39)". What a visitor sees: [../../site.md](../../site.md), "Step 39".

## Decisions

- **Both lists are under `lists`** (`lists.social`, `lists.sponsors`), not at the document's top level. The Editor's list
  controls, the validator, the changes list and the database's count of changed parts (`site_changed_keys`, migration
  0011) all work on what is under `lists`, each list by itself, so no migration was needed.
- **"Wherever a footer is drawn" is the home page.** The gallery and the pay page have a link back and no footer, and they
  still have none.
- **The glyphs are one file**, `public/look/social/icons.svg`, a `<symbol>` for each network, asked for by `<use>`. A link
  the document does not have costs nothing, and a page with no links does not ask for the file.
- **A month is chosen from a list**, not from the browser's month box, which Firefox and Safari on a computer do not have.
  Choosing one month fills the other in, and "No month" clears both, so a sponsor cannot be left with half.
- **"Current" is worked out twice.** A page can stay on the CDN for a day after it was drawn. The server draws those who are
  current and, hidden, those who become so within two days; `site.js` then shows and hides them by the day in New York, as
  it does the announcement banner.
- **The page carries only the sponsors with months** (`sponsors` in the `#sc-site` block), for the event cards and the board,
  which `ui.js` draws. Without months it carries nothing more than before.
- **A sponsor with no logo shows their name**, in the same tile. So does one whose photo is hidden or deleted later.
- **A Sponsors section with nobody to show is not drawn**, nor is a link to it, and Editor Mode says why. The same now goes
  for a link to a Photos or Video section with nothing to show, which led nowhere before.
- **Two Sponsors sections that had different lists now each show everyone.** One list for the site means a section no longer
  has its own. A page with one Sponsors section draws the same, pixel for pixel. The live site had none when this was made.
- **The upgrade drops nobody.** Three full sections could make 48 sponsors, eight more than a list may hold: they are all
  kept, and Editor Mode asks for fewer before it saves. A published version with that many would not pass the check, and the
  default page would show. The live page had no Sponsors section when this was made, so there is
  nobody for it to happen to.
- **A sponsor's address keeps its query**, since a page may need it, and loses only what says who sent the visitor
  (`utm_…`, `fbclid`, `gclid` and the like: `cleanLink` in `public/shared/social.js`). A social link takes no query at all.

## The icons and their owners' rules

The five glyphs are Simple Icons' (16.41.0, CC0 1.0), copied as its package publishes them with its licence, and never redrawn
(`test/site-social.test.js` compares the file the page loads with them). CC0 covers the drawings; the marks stay their owners',
whose rules are below. **None of the owners' pages could be opened from where this was built**: the rules come from web search
summaries of those pages, read December 2026, so they are worth a look before launch.

| Network | Where the rules are | What they say, as summarised | What is done |
|---|---|---|---|
| Facebook | meta.com/brand/resources/facebook/logo | Clear space of a quarter of its width; at least 16 px; not in your own brand's colour; one colour allowed in white (black was not confirmed) | 29 px, white or black, 7.5 px inside the button and 8 px between buttons |
| Instagram | about.meta.com/brand/resources/instagram/icons | Any one solid colour, black or white; never under 29 px; clear space of half its size; not reshaped; with others in a row it needs no words beside it | 29 px, and 15.5 px to the next button's edge |
| YouTube | brand.youtube | The icon alone in a row of social links; one colour, white or almost black, with the triangle cut out; at least 20 px tall; clear space of the triangle's size | 29 px wide, about 20.4 px tall, the triangle cut out |
| Meetup | help.meetup.com, "Trademark Guidelines" | An organiser may use it for their own group, unaltered, with the group's name; no rule on one colour was found | Unaltered, with the group's name as its label and tooltip |
| Linktree | none found | | As the others |

The size and the gap are Instagram's, the strictest: a 29 px glyph in a 44 px glass button, 8 px from the next. White on Dusk,
Graphite and High contrast, black on Sunrise, with no brand colour behind any of them.

## For the kit

- **The icon link** (`lk-iconlinks`, `lk-iconlink`) and **the tooltip** (`lk-tip`), which the kit did not have:
  [../../look.md](../../look.md). Step 41 can use both for the podcast's links.
- Not in the kit: the row of sponsors on a card and on the board (`.spn`, `public/ui.css`), which only those two places have.

## Left out

- **The live groups' names or counts**: nothing is asked of the four sites, so no script, frame or picture of theirs loads.
- **A tier on an event's card**: the logos are in tier order there, without headings.
- **A sponsors page of its own**, as the old site has. The footer's link goes to the first Sponsors section, once there is one.

## Pictures

In [Dusk](step-39-dusk.jpg) and in [Sunrise](step-39-sunrise.jpg): the phone menu, the footer, the Sponsors section, an event's card and
the board. The sponsors are made up and their logos are the seed photos.

## Speed

`/` as an iPhone 13, on the local server, the median of three loads, before (`b0456f7`) and after: one more file
(`/look/social/icons.svg`, 6 KB, 2.6 KB compressed), 980 KB and 1,001 KB in all with nothing compressed. The first paint
stays within the runs' own spread. `npm run perf` counts that file twice, since its address in the page ends in `#facebook`.
