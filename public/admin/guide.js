/* The guide (step 52), for owners: what "The guide" on "Is PayPal ready?" and on "Is Bitcoin ready?" opens, inside the card.
   The words are the repository's own, docs/paypal-turn-on.md and docs/bitcoin.md, as GET payments/guide gives them
   (lib/admin/guides.js); this file only draws them.

   Loaded the first time a guide is opened (admin.js's guideFiles). A classic script: it adds drawGuide to SCPORTAL. Every
   call goes through window.SCADMIN (api.js), and everything the server sends goes on the page as text, never as HTML. */
(function () {
  'use strict';
  var A = window.SCADMIN, P = window.SCPORTAL, h = window.SCDOM.h;
  var got = {};

  function words(list) {
    return list.map(function (w) {
      if (typeof w === 'string') return w;
      if (w.href) return h('a', { href: w.href, target: '_blank', rel: 'noopener', text: w.a });
      return h(w.b ? 'b' : 'code', { text: w.b || w.code });
    });
  }
  function items(tag, list) {
    return h(tag, null, list.map(function (i) { return h('li', null, words(i.x).concat(i.ul ? [items('ul', i.ul)] : [])); }));
  }
  function part(b) {
    if (b.h) return h('h3', null, words(b.h));
    if (b.p) return h('p', null, words(b.p));
    if (b.rows) {
      return h('dl', { class: 'setup' }, b.rows.map(function (r) {
        return h('div', { class: 'su-row' }, [h('dt', null, [h('span', null, words(r.name))])].concat(r.says.map(function (s) {
          return h('dd', null, (s[0] ? [s[0] + ': '] : []).concat(words(s[1])));
        })));
      }));
    }
    return items(b.ol ? 'ol' : 'ul', b.ol || b.ul);
  }

  /** The guide called name in box; answers a promise of whether it is there. */
  function drawGuide(box, name) {
    if (!got[name]) {
      return A.payments('/guide?name=' + name).then(function (res) {
        if (!res.ok) { P.failed(res); return false; }
        got[name] = res.data;
        return drawGuide(box, name);
      });
    }
    box.textContent = '';
    got[name].blocks.forEach(function (b) { box.appendChild(part(b)); });
    box.setAttribute('aria-label', got[name].title);
    return Promise.resolve(true);
  }

  P.add({ drawGuide: drawGuide });
})();
