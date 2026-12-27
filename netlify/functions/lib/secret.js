// Encrypts bot owners' private AI keys before they are stored (AES-256-GCM).
// The encryption key comes from BOT_SECRET_KEY (recommended) or, if that is missing,
// is derived from a privileged Supabase key. Preserve legacy keys for existing ciphertext.
const crypto = require('crypto');
const master = () => crypto.createHash('sha256').update(String(process.env.BOT_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || 'socio-dev-only')).digest();
function seal(plain) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', master(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'v1:' + [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join(':');
}
function open(sealed) {
  try {
    const p = String(sealed || '').split(':'); if (p[0] !== 'v1' || p.length !== 4) return '';
    const d = crypto.createDecipheriv('aes-256-gcm', master(), Buffer.from(p[1], 'base64')); d.setAuthTag(Buffer.from(p[2], 'base64'));
    return Buffer.concat([d.update(Buffer.from(p[3], 'base64')), d.final()]).toString('utf8');
  } catch (e) { return ''; }
}
module.exports = { seal, open };
