// Shared helpers for Journal fulfillment. Storage is Netlify Blobs; tests inject a fake store.
const crypto = require('crypto');

const FILES = {
  journal: { key: 'The_Assignment_Room_Journal.pdf', label: 'The Assignment Room Journal (90-Day Guided Journal)' },
  signs: { key: 'The_7_Signs_Workbook.pdf', label: 'The 7 Signs You\'ve Outgrown Your Current Assignment (Bonus Workbook)' }
};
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

function deliveryEmail(firstName, url) {
  const greet = 'Hey Sweetie,'; // wording approved in ChatGPT review; see QC note on greeting for buyers
  const diag = 'https://assignmentroom.com/entry-room';
  const text = [
    greet, '',
    'Welcome to this next step in learning how to live on assignment.', '',
    'I\'m excited to share these resources with you because they were created to help you move from reflecting on what God has shown you to intentionally walking it out.', '',
    'Your downloads:',
    '1. The Assignment Room Journal: Your 90-Day Guided Journey',
    '2. The 7 Signs You\'ve Outgrown Your Current Assignment: Your Bonus Workbook', '',
    'Download My Journal and Bonus Workbook: ' + url, '',
    'Start with the Before You Begin section. Give yourself permission to be honest, to reflect and to discover what this season is teaching you.', '',
    'You don\'t have to have all the answers before you begin.', '',
    'And remember, this isn\'t about perfection. It\'s about participation.', '',
    'If you have any difficulty accessing your files, simply reply to this email.', '',
    'We\'re growing through this together.', '',
    'With purpose,', '',
    'Jackie Parker', 'Founder, The Assignment Room™', '',
    'P.S. If you\'re still trying to understand where you are in your assignment journey, take our free Readiness Diagnostic: ' + diag
  ].join('\n');
  const p = function (s) { return '<p style="margin:0 0 16px">' + s + '</p>'; };
  const html = '<div style="font-family:Georgia,serif;font-size:17px;line-height:1.6;color:#292826;max-width:560px;margin:0 auto;padding:24px">' +
    p(greet) + p('Welcome to this next step in learning how to live on assignment.') +
    p('I\'m excited to share these resources with you because they were created to help you move from reflecting on what God has shown you to intentionally walking it out.') +
    p('<b>Your downloads:</b><br>1. The Assignment Room Journal: Your 90-Day Guided Journey<br>2. The 7 Signs You\'ve Outgrown Your Current Assignment: Your Bonus Workbook') +
    '<p style="margin:24px 0"><a href="' + url + '" style="background:#3C4940;color:#F7F3EB;text-decoration:none;padding:16px 26px;display:inline-block;font-family:Arial,sans-serif">Download My Journal and Bonus Workbook</a></p>' +
    p('Start with the Before You Begin section. Give yourself permission to be honest, to reflect and to discover what this season is teaching you.') +
    p('You don\'t have to have all the answers before you begin.') +
    p('And remember, this isn\'t about perfection. It\'s about participation.') +
    p('If you have any difficulty accessing your files, simply reply to this email.') +
    p('We\'re growing through this together.') +
    p('With purpose,<br><br>Jackie Parker<br>Founder, The Assignment Room™') +
    p('P.S. If you\'re still trying to understand where you are in your assignment journey, take our free <a href="' + diag + '">Readiness Diagnostic</a>.') + '</div>';
  return { subject: 'You\'re officially beginning your 90-day journey!', text: text, html: html };
}

module.exports = { FILES, MAX_DOWNLOADS_PER_FILE, newToken, verifyStripeSignature, deliveryEmail };
