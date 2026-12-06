// TEMPORARY. Loads the two PDFs into the private "journal-files" store. Remove before merge.
// Accepts only files whose SHA-256 matches the approved PDFs, so no secret is needed.
const crypto = require('crypto');
const lib = require('../lib/journal');
const { getStore, connectLambda } = require('@netlify/blobs');
const ALLOWED = {
  journal: 'bad25cb145e566bb5838013f66658062236a4e18800dbb81b0b640b2716fe917',
  signs: 'a958d569eebc7d7d921f2d4ad73261c14279ea988e621c34e42ad11a9a99844c'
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
