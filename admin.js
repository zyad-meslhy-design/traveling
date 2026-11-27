// حماية صفحة الأدمن: كلمة السر من متغير بيئة ADMIN_PASSWORD (مش في الكود).
// لو المتغير مش موجود، صفحة الأدمن بتتقفل بالكامل.
const crypto = require('crypto');

const SESSION_HOURS = 12;
const COOKIE = 'trv_admin';

function sha(s) { return crypto.createHash('sha256').update(String(s)).digest(); }
function safeEqual(a, b) { return crypto.timingSafeEqual(sha(a), sha(b)); }

function createAdmin(env = process.env) {
  const password = env.ADMIN_PASSWORD || '';
  const enabled = password.length >= 8;
  const key = sha('trv-session|' + password);
  const sign = (exp) => crypto.createHmac('sha256', key).update(String(exp)).digest('hex');
  const attempts = new Map(); // ip -> { n, until }

  function token() {
    const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
    return `${exp}.${sign(exp)}`;
  }
  function validToken(t) {
    if (!enabled || typeof t !== 'string') return false;
    const [exp, sig] = t.split('.');
    if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
    return safeEqual(sig, sign(exp));
  }
  function cookieOf(req) {
    const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
    return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : '';
  }
  function isAuthed(req) { return validToken(cookieOf(req)); }

  function login(req, res) {
    if (!enabled) return res.status(503).json({ error: 'لوحة الإدارة مش مفعّلة على السيرفر ده' });
    const ip = req.ip || 'x';
    const a = attempts.get(ip) || { n: 0, until: 0 };
    if (a.until > Date.now()) return res.status(429).json({ error: 'محاولات كتير. استنى شوية وجرب تاني' });
    const given = String((req.body && req.body.password) || '');
    if (!safeEqual(given, password)) {
      a.n += 1;
      if (a.n >= 5) { a.n = 0; a.until = Date.now() + 5 * 60 * 1000; }
      attempts.set(ip, a);
      return res.status(401).json({ error: 'كلمة السر غلط' });
    }
    attempts.delete(ip);
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie',
      `${COOKIE}=${encodeURIComponent(token())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${secure ? '; Secure' : ''}`);
    res.json({ ok: true });
  }
  function logout(req, res) {
    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
    res.json({ ok: true });
  }
  function require_(req, res, next) {
    if (isAuthed(req)) return next();
    res.status(401).json({ error: 'لازم تسجل دخول الأول' });
  }
  return { enabled, login, logout, requireAuth: require_, isAuthed };
}

module.exports = { createAdmin };
