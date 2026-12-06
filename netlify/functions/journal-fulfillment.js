// netlify/functions/journal-fulfillment.js
// Stripe webhook for The Assignment Room Journal ($27). Separate from stripe-workshop-webhook.js
// so the existing workshop and program flows are not touched.
//
// Needs (Netlify env vars): STRIPE_JOURNAL_WEBHOOK_SECRET (whsec_ of a NEW webhook endpoint for this URL),
//   JOURNAL_PAYMENT_LINK_ID (plink_...), RESEND_API_KEY (or the chosen email provider),
//   MAILCHIMP_API_KEY + MAILCHIMP_SERVER_PREFIX (already set).
// Only a signed, paid checkout.session.completed for THIS payment link creates access.
const crypto = require('crypto');
const lib = require('../lib/journal');
const { getStore, connectLambda } = require('@netlify/blobs');
const LIST_ID = '697372b43e';
const FROM = 'Jackie Parker <jackie@assignmentroom.com>';
const SITE = process.env.SITE_URL || 'https://assignmentroom.com';

async function sendEmail(to, msg, fetchFn) {
  const resp = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: 'jackie@assignmentroom.com', subject: msg.subject, text: msg.text, html: msg.html })
  });
  if (!resp.ok) throw new Error('email provider ' + resp.status + ' ' + (await resp.text()));
}

async function mailchimpOptIn(email, first, last, fetchFn, product) {
  const P = lib.PRODUCTS[product || 'journal'];
  const key = process.env.MAILCHIMP_API_KEY, server = process.env.MAILCHIMP_SERVER_PREFIX;
  if (!key || !server) throw new Error('mailchimp env missing');
  const hash = crypto.createHash('md5').update(email).digest('hex');
  const base = 'https://' + server + '.api.mailchimp.com/3.0/lists/' + LIST_ID + '/members/' + hash;
  const auth = 'Basic ' + Buffer.from('anystring:' + key).toString('base64');
  const put = await fetchFn(base, { method: 'PUT', headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email_address: email, status_if_new: 'subscribed', merge_fields: { FNAME: first, LNAME: last } }) });
  if (!put.ok) throw new Error('mailchimp upsert ' + put.status);
  const tag = await fetchFn(base + '/tags', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tags: [{ name: P.tag, status: 'active' }, { name: P.optTag, status: 'active' }] }) });
  if (!tag.ok) throw new Error('mailchimp tag ' + tag.status);
}

async function notifyJackie(fields, fetchFn) {
  try {
    const params = new URLSearchParams(); params.append('form-name', 'ar-alerts');
    Object.keys(fields).forEach(function (k) { params.append(k, fields[k] == null ? '' : String(fields[k])); });
    await fetchFn(SITE + '/ar-alerts.html', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString(), redirect: 'manual' });
  } catch (e) { console.error('journal-fulfillment: alert failed', e); }
}

async function bumpStats(store, session, optIn, product) {
  const s = (await store.get('stats', { type: 'json' })) || { since: new Date().toISOString().slice(0, 10), purchases: 0, grossCents: 0, optIns: 0, bySource: {}, byMonth: {} };
  const src = String(session.client_reference_id || 'direct').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'direct';
  const month = new Date().toISOString().slice(0, 7);
  s.byProduct = s.byProduct || {}; s.byProduct[product || 'journal'] = (s.byProduct[product || 'journal'] || 0) + 1; s.purchases += 1; s.grossCents += session.amount_total || 0; if (optIn) s.optIns += 1;
  s.bySource[src] = (s.bySource[src] || 0) + 1; s.byMonth[month] = (s.byMonth[month] || 0) + 1; s.updated = new Date().toISOString();
  await store.setJSON('stats', s);
}

// deps injectable for tests
async function handle(event, deps) {
  const fetchFn = deps.fetch, store = deps.store;
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  const secret = process.env.STRIPE_JOURNAL_WEBHOOK_SECRET;
  if (!secret) { console.error('journal-fulfillment: STRIPE_JOURNAL_WEBHOOK_SECRET not set'); return { statusCode: 500, body: 'Not configured' }; }
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
  const sig = event.headers['stripe-signature'] || event.headers['Stripe-Signature'];
  if (!lib.verifyStripeSignature(raw, sig, secret, 300)) return { statusCode: 401, body: 'Invalid signature' };
  let ev; try { ev = JSON.parse(raw); } catch (e) { return { statusCode: 400, body: 'Invalid JSON' }; }
  if (ev.type !== 'checkout.session.completed') return { statusCode: 200, body: JSON.stringify({ skipped: ev.type }) };
  const session = (ev.data && ev.data.object) || {};
  const product = lib.productFor(session.payment_link);
  if (!product) return { statusCode: 200, body: JSON.stringify({ skipped: 'not the journal link' }) };
  if (session.payment_status !== 'paid') return { statusCode: 200, body: JSON.stringify({ skipped: 'not paid: ' + session.payment_status }) };

  const d = session.customer_details || {};
  const email = String(d.email || session.customer_email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { statusCode: 400, body: 'Missing or invalid email' };
  const full = String(d.name || '').trim(); const first = full.split(' ')[0] || ''; const last = full.split(' ').slice(1).join(' ');
  const optIn = !!(session.consent && session.consent.promotions === 'opt_in');

  let rec = await store.get('session:' + session.id, { type: 'json' });
  const isNewSale = !rec;
  if (!rec) {
    const token = lib.newToken();
    rec = { product: product, token: token, email: email, name: full, created: new Date().toISOString(), emailed: false, optIn: optIn, amount: session.amount_total };
    await store.setJSON('token:' + token, { product: product, sessionId: session.id, email: email, created: rec.created, downloads: {} });
    await store.setJSON('session:' + session.id, rec);
    await bumpStats(store, session, optIn, product);
  }
  try {
    if (!rec.emailed) {
      await sendEmail(email, lib.deliveryEmail(first, SITE + '/journal-download?t=' + rec.token, product), fetchFn);
      rec.emailed = true; await store.setJSON('session:' + session.id, rec);
    }
    if (optIn && !rec.mc) { await mailchimpOptIn(email, first, last, fetchFn, product); rec.mc = true; await store.setJSON('session:' + session.id, rec); }
  } catch (err) {
    console.error('journal-fulfillment: step failed', err); // 500 makes Stripe retry; steps are idempotent
    return { statusCode: 500, body: 'Fulfillment step failed' };
  }
  if (isNewSale) await notifyJackie({ subject: (product === 'workbook' ? 'Workbook' : 'Journal') + ' purchased - ' + (full || email), alert_type: (product === 'workbook' ? 'Workbook sale' : 'Journal sale'), name: full || '(not given)', email: email,
    amount: '$' + ((session.amount_total || 0) / 100).toFixed(2), details: optIn ? 'Opted in to marketing emails.' : 'Did not opt in to marketing.' }, fetchFn);
  return { statusCode: 200, body: JSON.stringify({ ok: true }) };
}

exports.handle = handle;
exports.handler = async function (event) {
  connectLambda(event);
  return handle(event, { fetch: fetch, store: getStore('journal') });
};
