const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const { defaultStore } = require('./store');
const { createAdmin } = require('./admin');

const PORT = process.env.PORT || 3000;

// ---------- منطق الأسعار (على السيرفر بس) ----------
function pad(n) { return String(n).padStart(2, '0'); }
function isoDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function availableDates() {
  const out = [];
  for (let i = 1; i <= config.bookingWindowDays; i++) {
    const d = new Date(); d.setDate(d.getDate() + i); out.push(isoDate(d));
  }
  return out;
}

function validate(body) {
  const { from, to, date, carType } = body || {};
  const passengers = Number(body && body.passengers);
  if (!config.cities.includes(from)) return { error: 'مدينة الانطلاق مش معروفة' };
  if (!config.cities.includes(to)) return { error: 'مدينة الوصول مش معروفة' };
  if (from === to) return { error: 'اختار وجهتين مختلفتين' };
  if (!availableDates().includes(date)) return { error: 'التاريخ ده مش متاح للحجز' };
  const car = config.carTypes.find((c) => c.id === carType);
  if (!car) return { error: 'نوع السيارة مش معروف' };
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > config.maxPassengers)
    return { error: `عدد الركاب لازم يكون من ١ لـ ${config.maxPassengers}` };
  return { ok: { from, to, date, car, passengers } };
}

function quote({ from, to, car, passengers, date }) {
  const base = config.basePrices[`${from}|${to}`] ?? config.basePrices[`${to}|${from}`];
  if (!base) return null;
  const price = Math.round((base * car.multiplier) / config.roundTo) * config.roundTo;
  return { from, to, date, carType: car.id, carLabel: car.label, passengers, price, currency: config.currency, fixed: true };
}

// ---------- التطبيق ----------
function createApp(store, admin = createAdmin()) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10kb' }));
  const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: 'حصلت مشكلة في السيرفر، حاول تاني' }); });

  app.get('/api/health', wrap(async (req, res) => { res.json({ ok: true, store: store.kind }); }));

  app.get('/api/cities', (req, res) => {
    res.json({
      cities: config.cities,
      carTypes: config.carTypes.map(({ id, label, note }) => ({ id, label, note })),
      maxPassengers: config.maxPassengers,
      dates: availableDates(),
      currency: config.currency,
    });
  });

  app.post('/api/quote', (req, res) => {
    const v = validate(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    const q = quote(v.ok);
    if (!q) return res.status(404).json({ error: 'مفيش خط بين المدينتين دول' });
    res.json(q);
  });

  app.post('/api/bookings', wrap(async (req, res) => {
    const v = validate(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    const q = quote(v.ok);
    if (!q) return res.status(404).json({ error: 'مفيش خط بين المدينتين دول' });
    for (let i = 0; i < 5; i++) {
      const reference = 'TRV-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      const booking = { reference, ...q, status: 'confirmed', demo: true, createdAt: new Date().toISOString() };
      if (await store.insert(booking)) return res.status(201).json(booking);
    }
    res.status(500).json({ error: 'مقدرناش نعمل رقم حجز، حاول تاني' });
  }));

  app.get('/api/bookings/:reference', wrap(async (req, res) => {
    const b = await store.get(String(req.params.reference).toUpperCase());
    if (!b) return res.status(404).json({ error: 'مفيش حجز بالرقم ده' });
    res.json(b);
  }));

  app.post('/api/admin/login', admin.login);
  app.post('/api/admin/logout', admin.logout);
  app.get('/api/admin/session', (req, res) => res.json({ enabled: admin.enabled, authed: admin.isAuthed(req) }));
  app.get('/api/admin/bookings', admin.requireAuth, wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const list = await store.list(req.query.q);
    res.json({ count: list.length, bookings: list });
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'المسار ده مش موجود' }));
  app.get('/admin', (req, res) => { res.set('Cache-Control', 'no-store'); res.sendFile(path.join(__dirname, 'public', 'admin.html')); });
  app.use(express.static(path.join(__dirname, 'public')));
  return app;
}

// الصورة الرئيسية محفوظة كنص (hero.png.b64) عشان الرفع من الموبايل. بنفكها أول تشغيل.
function ensureHero() {
  const png = path.join(__dirname, 'public', 'hero.png');
  const b64 = png + '.b64';
  if (!fs.existsSync(png) && fs.existsSync(b64)) {
    fs.writeFileSync(png, Buffer.from(fs.readFileSync(b64, 'utf8').replace(/\s+/g, ''), 'base64'));
  }
}

async function start() {
  ensureHero();
  const store = defaultStore();
  await store.init();
  createApp(store).listen(PORT, () => console.log(`Traveling شغال على المنفذ ${PORT} (التخزين: ${store.kind})`));
}

if (require.main === module) {
  start().catch((e) => { console.error('فشل تشغيل السيرفر:', e.message); process.exit(1); });
}
module.exports = { createApp };
