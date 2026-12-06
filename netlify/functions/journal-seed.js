// TEMPORARY. Loads the two PDFs into the private "journal-files" store. Remove before merge.
// Accepts only files whose SHA-256 matches the approved PDFs, so no secret is needed.
const crypto = require('crypto');
const lib = require('../lib/journal');
const { getStore, connectLambda } = require('@netlify/blobs');
const ALLOWED = {
  journal: '93691dcd2134fc511728820a15d087d9924ac45a3c9caa928ec0c130e3d507b3',
  signs: 'f42ddde002e767ce903259870eafb5dc96cd18ddc84f2f85f57568898ed6da13'
};
exports.handler = async function (event) {
  connectLambda(event);
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  const f = (event.queryStringParameters || {}).f;
  const file = lib.FILES[f];
  if (!file) return { statusCode: 404, body: 'Unknown file' };
  const buf = Buffer.from(event.body || '', event.isBase64Encoded ? 'base64' : 'utf8');
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  if (hash !== ALLOWED[f]) return { statusCode: 400, body: JSON.stringify({ ok: false, error: 'hash mismatch', got: hash }) };
  await getStore('journal-files').set(file.key, buf);
  const back = await getStore('journal-files').get(file.key, { type: 'arrayBuffer' });
  const ok = !!back && crypto.createHash('sha256').update(Buffer.from(back)).digest('hex') === ALLOWED[f];
  return { statusCode: ok ? 200 : 500, body: JSON.stringify({ ok: ok, file: file.key, bytes: buf.length }) };
};
