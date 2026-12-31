// Shared helpers for Journal fulfillment. Storage is Netlify Blobs; tests inject a fake store.
const crypto = require('crypto');

const FILES = {
  journal: { key: 'The_Assignment_Room_Journal.pdf', label: 'The Assignment Room Journal (90-Day Guided Journal)' },
  signs: { key: 'The_7_Signs_Workbook.pdf', label: 'The 7 Signs You\'ve Outgrown Your Current Assignment (Workbook)' }
};
// Each product delivers only its own file(s). Old records without a product are treated as the journal.
const PRODUCTS = {
  journal: { files: ['journal'], heading: 'You\'re officially beginning your 90-day journey.', how: ['Open your journal and turn the pages like a book. It works on your phone, tablet or computer.', 'Tap any line and write. Your words save as you go, so you can come back through this same link.', 'Start with the Before You Begin section, then write your Assignment Statement.', 'Keep your link private. Anyone who has it can read what you wrote.'], tag: 'AR-Journal-Purchased', optTag: 'AR-Journal-OptIn' },
  workbook: { files: ['signs'], heading: 'Your workbook is ready.', how: ['Download your workbook and save it where you can find it.', 'Type directly into the fillable PDF, write on the pages using a compatible annotation app, or print your pages.', 'Start with the first page and work through it at your own pace.'], tag: 'AR-Workbook-Purchased', optTag: 'AR-Workbook-OptIn' }
};
function productFor(linkId, env) {
  env = env || process.env;
  if (linkId && env.JOURNAL_PAYMENT_LINK_ID && linkId === env.JOURNAL_PAYMENT_LINK_ID) return 'journal';
  const wb = env.WORKBOOK_PAYMENT_LINK_ID || 'plink_1UjYejFGAdsHSJ1nZ1Wwt1sG'; // public Stripe link id, not a secret
  if (linkId && linkId === wb) return 'workbook';
  return null;
}
const MAX_DOWNLOADS_PER_FILE = 25; // soft cap to discourage link sharing; Jackie can reset

function newToken() { return crypto.randomBytes(24).toString('hex'); }

function verifyStripeSignature(rawBody, sigHeader, secret, toleranceSec) {
  if (!sigHeader || !secret) return false;
  const parts = {};
  sigHeader.split(',').forEach(function (p) { const i = p.indexOf('='); if (i > 0) parts[p.slice(0, i)] = p.slice(i + 1); });
  if (!parts.t || !parts.v1) return false;
  const age = Math.abs(Date.now() / 1000 - Number(parts.t));
  if (toleranceSec && age > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(parts.t + '.' + rawBody, 'utf8').digest('hex');
  try { return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(parts.v1, 'hex')); } catch (e) { return false; }
}

function deliveryEmail(firstName, url, product) {
  if (product === 'workbook') return workbookEmail(firstName, url);
  const greet = 'Hey Sweetie,'; // wording approved in ChatGPT review; see QC note on greeting for buyers
  const diag = 'https://assignmentroom.com/entry-room';
  const text = [
    greet, '',
    'Welcome to this next step in learning how to live on assignment.', '',
    'I\'m excited to share these resources with you because they were created to help you move from reflecting on what God has shown you to intentionally walking it out.', '',
    'Your journal:',
    'The Assignment Room Journal: Your 90-Day Guided Journey', '',
    'Open My Journal: ' + url, '',
    'Start with the Before You Begin section. Give yourself permission to be honest, to reflect and to discover what this season is teaching you.', '',
    'You don\'t have to have all the answers before you begin.', '',
    'And remember, this isn\'t about perfection. It\'s about participation.', '',
    'If you have any difficulty opening your journal, simply reply to this email.', '',
    'We\'re growing through this together.', '',
    'With purpose,', '',
    'Jackie Parker', 'Founder, The Assignment Room™', '',
    'P.S. If you\'re still trying to understand where you are in your assignment journey, take our free Readiness Diagnostic: ' + diag
  ].join('\n');
  const p = function (s) { return '<p style="margin:0 0 16px">' + s + '</p>'; };
  const html = '<div style="font-family:Georgia,serif;font-size:17px;line-height:1.6;color:#292826;max-width:560px;margin:0 auto;padding:24px">' +
    p(greet) + p('Welcome to this next step in learning how to live on assignment.') +
    p('I\'m excited to share these resources with you because they were created to help you move from reflecting on what God has shown you to intentionally walking it out.') +
    p('<b>Your journal:</b><br>The Assignment Room Journal: Your 90-Day Guided Journey') +
    '<p style="margin:24px 0"><a href="' + url + '" style="background:#3C4940;color:#F7F3EB;text-decoration:none;padding:16px 26px;display:inline-block;font-family:Arial,sans-serif">Open My Journal</a></p>' +
    p('Start with the Before You Begin section. Give yourself permission to be honest, to reflect and to discover what this season is teaching you.') +
    p('You don\'t have to have all the answers before you begin.') +
    p('And remember, this isn\'t about perfection. It\'s about participation.') +
    p('If you have any difficulty opening your journal, simply reply to this email.') +
    p('We\'re growing through this together.') +
    p('With purpose,<br><br>Jackie Parker<br>Founder, The Assignment Room™') +
    p('P.S. If you\'re still trying to understand where you are in your assignment journey, take our free <a href="' + diag + '">Readiness Diagnostic</a>.') + '</div>';
  return { subject: 'You\'re officially beginning your 90-day journey!', text: text, html: html };
}

// Workbook delivery email. Copy approved by ChatGPT 2026-12-06; awaiting Jackie's approval of the implementation.
function workbookEmail(firstName, url) {
  const greet = 'Hey Sweetie,';
  const diag = 'https://assignmentroom.com/entry-room';
  const lines = [
    'Before you make a decision about what\'s next, give yourself permission to examine where you are.',
    'Sometimes we\'re ready for something new. Sometimes we\'re just tired of what the current season requires of us. It\'s important to understand the difference.',
    'Your workbook is ready.',
    'Set aside some uninterrupted time. Pray. Be honest about what surfaces. You don\'t have to reach a conclusion in one sitting.',
    'If you have any trouble accessing your workbook, simply reply to this email.'
  ];
  const ps = 'Not sure where you are in your assignment journey? Take our free Readiness Diagnostic.';
  const text = [greet, '', lines[0], '', lines[1], '', lines[2], '', 'Download My Workbook: ' + url, '', lines[3], '', lines[4], '', 'With purpose,', '', 'Jackie Parker', 'Founder, The Assignment Room\u2122', '',
    'P.S. ' + ps + ' ' + diag].join('\n');
  const p = function (x) { return '<p style="margin:0 0 16px">' + x + '</p>'; };
  const html = '<div style="font-family:Georgia,serif;font-size:17px;line-height:1.6;color:#292826;max-width:560px;margin:0 auto;padding:24px">' + p(greet) + p(lines[0]) + p(lines[1]) + p(lines[2]) +
    '<p style="margin:24px 0"><a href="' + url + '" style="background:#3C4940;color:#F7F3EB;text-decoration:none;padding:16px 26px;display:inline-block;font-family:Arial,sans-serif">Download My Workbook</a></p>' +
    p(lines[3]) + p(lines[4]) + p('With purpose,<br><br>Jackie Parker<br>Founder, The Assignment Room\u2122') +
    p('P.S. Not sure where you are in your assignment journey? Take our free <a href="' + diag + '">Readiness Diagnostic</a>.') + '</div>';
  return { subject: 'Your 7 Signs workbook is ready', text: text, html: html };
}

module.exports = { PRODUCTS, productFor, FILES, MAX_DOWNLOADS_PER_FILE, newToken, verifyStripeSignature, deliveryEmail };
