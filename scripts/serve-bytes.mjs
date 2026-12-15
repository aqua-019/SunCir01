// Sends bytes with one byte range when the browser asks for one, as Vercel and Blob's CDN do. Safari will not play a
// video from a server without ranges. Shared by the dev server and the Blob fake.

// One byte range, as browsers ask for video: { start, end } or 'bad' or null for the whole file.
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m) return null;
  let start = m[1] === '' ? null : Number(m[1]);
  let end = m[2] === '' ? null : Number(m[2]);
  if (start === null && end === null) return 'bad';
  if (start === null) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else if (end === null || end >= size) end = size - 1;
  if (start > end || start >= size) return 'bad';
  return { start, end };
}

// etag (step 20, the dev server's files): sent with the file, and a request whose If-None-Match names it is answered
// 304 with no body, as Vercel answers a browser that revalidates a static file it has kept.
export function sendBytes(req, res, { size, type, open, extra = new Map(), cacheControl, etag = null }) {
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': cacheControl };
  if (etag) headers.etag = etag;
  for (const [k, v] of extra) headers[k] = v;
  if (etag && String(req.headers['if-none-match'] || '').split(',').map((t) => t.trim()).includes(etag)) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  const range = parseRange(req.headers.range, size);
  if (range === 'bad') {
    res.writeHead(416, { ...headers, 'content-range': `bytes */${size}` });
    res.end();
    return;
  }
  if (range) {
    res.writeHead(206, { ...headers, 'content-range': `bytes ${range.start}-${range.end}/${size}`, 'content-length': range.end - range.start + 1 });
    if (req.method === 'HEAD') return res.end();
    open(range.start, range.end).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': size });
  if (req.method === 'HEAD') return res.end();
  open(0, size - 1).pipe(res);
}
