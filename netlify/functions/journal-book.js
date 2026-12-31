// The Journal flip book. Every call needs a buyer's token for a product that includes the journal.
// GET ?t=&p=001..163 page picture | &d=book page layout | &d=pdf printable copy | &d=write her saved writing
// POST ?t=&d=write  {fieldId:[text, time]} merges by newest time. Writing lives in the private "journal" store.
const lib = require('../lib/journal'); const vault = require('../lib/journal-vault');
const { getStore, connectLambda } = require('@netlify/blobs');
const J = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
const no = function (c) { return { statusCode: c, headers: J, body: '{}' }; };
const MAX = 1500000;

async function handle(event, deps) {
  if ((event.queryStringParameters || {}).d === 'check') return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ ok: ['book.json', '001.webp', '163.webp', 'The_Assignment_Room_Journal.pdf'].every(function (f) { return !!vault.read(f); }) }) }; // health check: says only whether the files open
  const q = event.queryStringParameters || {}; const store = deps.store;
  if (!/^[a-f0-9]{48}$/.test(q.t || '')) return no(404);
  const rec = await store.get('token:' + q.t, { type: 'json' });
  if (!rec || (lib.PRODUCTS[rec.product] || lib.PRODUCTS.journal).files.indexOf('journal') < 0) return no(404);
  const key = 'writing:' + q.t;
  if (q.d === 'write') {
    const have = (await store.get(key, { type: 'json' })) || {};
    if (event.httpMethod === 'GET') return { statusCode: 200, headers: J, body: JSON.stringify(have) };
    if (event.httpMethod !== 'POST') return no(405);
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
    if (raw.length > MAX) return no(413);
    let add; try { add = JSON.parse(raw); } catch (e) { return no(400); }
    if (!add || typeof add !== 'object' || Array.isArray(add)) return no(400);
    Object.keys(add).forEach(function (k) {
      const v = add[k];
      if (!/^\d{1,3}[tc]\d{1,3}$/.test(k) || !Array.isArray(v) || typeof v[0] !== 'string' || typeof v[1] !== 'number') return;
      if (!have[k] || v[1] >= have[k][1]) have[k] = [v[0].slice(0, 20000), v[1]];
    });
    const out = JSON.stringify(have); if (out.length > MAX) return no(413);
    await store.setJSON(key, have);
    return { statusCode: 200, headers: J, body: '{"ok":true}' };
  }
  if (event.httpMethod !== 'GET') return no(405);
  const send = function (f, type, extra) {
    const b = vault.read(f); if (!b) return no(503);
    return { statusCode: 200, isBase64Encoded: true, body: b.toString('base64'), headers: Object.assign({ 'Content-Type': type, 'Cache-Control': 'private, max-age=604800' }, extra || {}) };
  };
  if (/^\d{3}$/.test(q.p || '') && +q.p >= 1 && +q.p <= 163) return send(q.p + '.webp', 'image/webp');
  if (q.d === 'book') return send('book.json', 'application/json');
  if (q.d === 'pdf') return send('The_Assignment_Room_Journal.pdf', 'application/pdf', { 'Cache-Control': 'private, no-store' });
  return no(404);
}
exports.handle = handle;
exports.handler = async function (event) { connectLambda(event); return handle(event, { store: getStore({ name: 'journal', consistency: 'strong' }) }); };
