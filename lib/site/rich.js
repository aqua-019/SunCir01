// The site document's words as HTML. Pure, no imports. public/site.js holds a copy of the same functions for the
// browser (window.SCSITE), and test/site-rich.test.js keeps the two in agreement.
//
// A word is plain text. Two kinds of word may carry more:
//
// - Placeholders: {name}, filled in where the word is used. vars are plain text and are escaped; html holds values the
//   code built itself (a <span data-sc-bind> on the server, a <b class="num"> in the browser) and goes in as it is.
//   A placeholder with no value stays as typed.
// - Rich text (kind "rich"), a tiny markup with only what the 0.2 site used:
//     **bold**            <b>bold</b>
//     ==highlight==       <span>highlight</span>   (the gold words in the hero's big line)
//     [text](target)      <a class="lnk in" href="target">text</a>, target a #section, a site path or https://
//     a line break        <br>
//   Marks do not nest: inside one, only text and placeholders. A mark that is not closed, or a link whose target is
//   not allowed, is shown as typed. The validator refuses both before a document is saved.
//
// Everything else is escaped: <script> shows as the text <script>.

const PLACEHOLDER = /\{([a-z][a-z0-9_]*)\}/g;

export function escText(s) {
  return String(s == null ? '' : s).replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
}

export function escAttr(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));
}

// A link target the renderer will draw: a #section, a path on this site, or an https address. Anything else
// (javascript:, data:, //host, a quote or a space) is not a link. The validator holds the stricter list.
export function safeHref(href) {
  const h = String(href || '');
  if (/^#[A-Za-z][A-Za-z0-9_-]*$/.test(h)) return true;
  if (/^\/(?!\/)[A-Za-z0-9/_-]*$/.test(h)) return true;
  return /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:[/?#][^\s"'<>`\\]*)?$/.test(h);
}

// The marks in a word, in order: [{ t: 'text' | 'b' | 'hl' | 'a' | 'br', s, href }]. Unclosed marks and links that
// are not allowed come back as text, and bad lists what was wrong (for the validator).
export function parse(src) {
  const s = String(src == null ? '' : src), out = [], bad = [];
  let i = 0, buf = '';
  const flush = () => { if (buf) { out.push({ t: 'text', s: buf }); buf = ''; } };
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (two === '**' || two === '==') {
      const end = s.indexOf(two, i + 2), inner = end < 0 ? '' : s.slice(i + 2, end);
      if (end > i + 2 && !/\*\*|==|\n/.test(inner)) {
        flush(); out.push({ t: two === '**' ? 'b' : 'hl', s: inner }); i = end + 2; continue;
      }
      bad.push({ code: 'bad_markup', mark: two }); buf += two; i += 2; continue;
    }
    if (s[i] === '[') {
      const m = /^\[([^\[\]\n]+)\]\((\S*)\)/.exec(s.slice(i));
      if (m) {
        if (safeHref(m[2])) { flush(); out.push({ t: 'a', s: m[1], href: m[2] }); i += m[0].length; continue; }
        bad.push({ code: 'bad_link', href: m[2] });
        buf += m[0]; i += m[0].length; continue;
      }
    }
    if (s[i] === '\n') { flush(); out.push({ t: 'br' }); i += 1; continue; }
    buf += s[i]; i += 1;
  }
  flush();
  return { parts: out, bad };
}

// Placeholders in a piece of text, escaped: vars as text, html as it is.
function fillEsc(s, vars, html) {
  let out = '', last = 0;
  PLACEHOLDER.lastIndex = 0;
  for (let m = PLACEHOLDER.exec(s); m; m = PLACEHOLDER.exec(s)) {
    out += escText(s.slice(last, m.index));
    const k = m[1];
    if (html && Object.prototype.hasOwnProperty.call(html, k)) out += String(html[k]);
    else if (vars && Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null) out += escText(String(vars[k]));
    else out += escText(m[0]);
    last = m.index + m[0].length;
  }
  return out + escText(s.slice(last));
}

// A plain-text word as HTML text: escaped, placeholders filled. No marks: ** stays **.
export function text(src, vars, html) {
  return fillEsc(String(src == null ? '' : src), vars, html);
}

// A rich word as HTML.
export function rich(src, vars, html) {
  return parse(src).parts.map((p) => {
    if (p.t === 'text') return fillEsc(p.s, vars, html);
    if (p.t === 'b') return '<b>' + fillEsc(p.s, vars, html) + '</b>';
    if (p.t === 'hl') return '<span>' + fillEsc(p.s, vars, html) + '</span>';
    if (p.t === 'a') return '<a class="lnk in" href="' + escAttr(p.href) + '">' + fillEsc(p.s, vars, html) + '</a>';
    return '<br>';
  }).join('');
}

// A word with its placeholders filled, as plain text (for textContent, toasts and attributes the caller escapes).
export function fill(src, vars) {
  return String(src == null ? '' : src).replace(PLACEHOLDER, (m, k) => (vars && Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null ? String(vars[k]) : m));
}

// The placeholders a word uses, in order, each once.
export function placeholders(src) {
  const seen = [];
  String(src == null ? '' : src).replace(PLACEHOLDER, (m, k) => { if (!seen.includes(k)) seen.push(k); return m; });
  return seen;
}

// Which word a key means: the key itself, or for a plural its .one or .other by vars.n.
export function pick(words, key, vars) {
  if (Object.prototype.hasOwnProperty.call(words, key)) return words[key];
  if (vars && vars.n != null) {
    const k = key + (Number(vars.n) === 1 ? '.one' : '.other');
    if (Object.prototype.hasOwnProperty.call(words, k)) return words[k];
  }
  return undefined;
}
