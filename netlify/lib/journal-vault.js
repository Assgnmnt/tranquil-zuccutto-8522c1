// The journal's page pictures, layout and PDF are stored encrypted, because this repository is public.
// Each .enc file is iv(12) + tag(16) + AES-256-GCM ciphertext. The key is the Netlify variable JOURNAL_FILE_KEY.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
function find(name) {
  return [path.join(__dirname, '..', 'private', 'journal'), path.join(process.cwd(), 'netlify', 'private', 'journal'), path.join(process.env.LAMBDA_TASK_ROOT || '/', 'netlify', 'private', 'journal')]
    .map(function (d) { return path.join(d, name + '.enc'); }).find(function (f) { return fs.existsSync(f); });
}
exports.read = function (name) {
  const key = process.env.JOURNAL_FILE_KEY || ''; const f = find(name);
  if (!f || !/^[a-f0-9]{64}$/.test(key)) { console.error('journal-vault: ' + (f ? 'missing key' : 'missing file ' + name)); return null; }
  try {
    const b = fs.readFileSync(f); const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]);
  } catch (e) { console.error('journal-vault: could not open ' + name); return null; }
};
