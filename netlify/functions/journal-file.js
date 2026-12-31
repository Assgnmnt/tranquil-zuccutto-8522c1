// GET ?t=<token>&f=journal|signs  -> streams the PDF from a private blob store ("journal-files").
const lib = require('../lib/journal');
const { getStore, connectLambda } = require('@netlify/blobs');

async function handle(event, deps) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method Not Allowed' };
  const q = event.queryStringParameters || {};
  const file = lib.FILES[q.f];
  if (!file || !/^[a-f0-9]{48}$/.test(q.t || '')) return { statusCode: 404, body: 'Not found' };
  const rec = await deps.store.get('token:' + q.t, { type: 'json' });
  if (!rec) return { statusCode: 404, body: 'Not found' };
  const prod = lib.PRODUCTS[rec.product] || lib.PRODUCTS.journal;
  if (prod.files.indexOf(q.f) < 0) return { statusCode: 404, body: 'Not found' };
  rec.downloads = rec.downloads || {};
  if ((rec.downloads[q.f] || 0) >= lib.MAX_DOWNLOADS_PER_FILE) return { statusCode: 429, body: 'Download limit reached. Email jackie@assignmentroom.com and we will reset it.' };
  let buf = null;
  if (q.f === 'journal') buf = require('../lib/journal-vault').read(file.key); // never falls back to the old edition
  else buf = await deps.files.get(file.key, { type: 'arrayBuffer' });
  if (!buf) { console.error('journal-file: missing blob', file.key); return { statusCode: 503, body: 'File temporarily unavailable. Email jackie@assignmentroom.com.' }; }
  rec.downloads[q.f] = (rec.downloads[q.f] || 0) + 1; await deps.store.setJSON('token:' + q.t, rec);
  return { statusCode: 200, isBase64Encoded: true, body: Buffer.from(buf).toString('base64'),
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="' + file.key + '"', 'Cache-Control': 'private, no-store' } };
}
exports.handle = handle;
exports.handler = async function (event) { connectLambda(event); return handle(event, { store: getStore('journal'), files: getStore('journal-files') }); };
