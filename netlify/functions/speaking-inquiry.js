// netlify/functions/speaking-inquiry.js
//
// Speaking page inquiries (assignmentroom.com/speak).
// Passes each inquiry to the existing "ar-alerts" Netlify form from the server,
// the same way sale and waitlist alerts are sent. Netlify emails that form to
// jackie@assignmentroom.com. Answers 200 only when the form accepted the post,
// so the page never thanks someone whose inquiry was not taken.

const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' });
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
  const d = new URLSearchParams(raw);

  // Honeypot: bots fill this, people never see it. Pretend success.
  if (clean(d.get('bot-field'), 10)) return reply(200, { ok: true });

  const name = clean(d.get('name'), 200), email = clean(d.get('email'), 254);
  const subject = clean(d.get('subject'), 300).replace(/[\r\n]+/g, ' ');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !subject) return reply(400, { error: 'Missing details' });

  const out = new URLSearchParams({
    'form-name': 'ar-alerts', subject: subject, alert_type: 'Speaking inquiry',
    name: name, email: email, details: clean(d.get('details'), 8000)
  });
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 8000);
  try {
    const resp = await fetch('https://assignmentroom.com/ar-alerts.html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: out.toString(), redirect: 'manual', signal: ctrl.signal
    });
    if (resp.status >= 400) { console.error('speaking-inquiry: ar-alerts returned', resp.status); return reply(502, { error: 'Not sent' }); }
    return reply(200, { ok: true });
  } catch (err) {
    console.error('speaking-inquiry: send failed', err && err.name);
    return reply(502, { error: 'Not sent' });
  } finally { clearTimeout(timer); }
};
