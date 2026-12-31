// GET ?session_id=cs_...  -> {ready:true, t:"<token>"} once the verified webhook has recorded that payment.
// GET ?t=<token>          -> {ok:true, files:[...]} for the hosted download page.
// Only the signed Stripe webhook writes session records, so this is payment-verified by construction.
const lib = require('../lib/journal');
const { getStore, connectLambda } = require('@netlify/blobs');
const J = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

async function handle(event, deps) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method Not Allowed' };
  const q = event.queryStringParameters || {}; const store = deps.store;
  if (q.session_id) {
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(q.session_id)) return { statusCode: 400, headers: J, body: JSON.stringify({ ready: false }) };
    const rec = await store.get('session:' + q.session_id, { type: 'json' });
    return { statusCode: 200, headers: J, body: JSON.stringify(rec ? { ready: true, t: rec.token, emailed: !!rec.emailed } : { ready: false }) };
  }
  if (q.t) {
    if (!/^[a-f0-9]{48}$/.test(q.t)) return { statusCode: 404, headers: J, body: JSON.stringify({ ok: false }) };
    const rec = await store.get('token:' + q.t, { type: 'json' });
    if (!rec) return { statusCode: 404, headers: J, body: JSON.stringify({ ok: false }) };
    const prod = lib.PRODUCTS[rec.product] || lib.PRODUCTS.journal;
    return { statusCode: 200, headers: J, body: JSON.stringify({ ok: true, heading: prod.heading, how: prod.how, files: prod.files.map(function (k) { return { id: k, label: lib.FILES[k].label, url: '/.netlify/functions/journal-file?t=' + q.t + '&f=' + k, read: k === 'journal' ? '/journal-read?t=' + q.t : undefined }; }) }) };
  }
  return { statusCode: 400, headers: J, body: JSON.stringify({ ok: false }) };
}
exports.handle = handle;
exports.handler = async function (event) { connectLambda(event); return handle(event, { store: getStore('journal') }); };
