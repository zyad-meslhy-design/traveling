// اختبار سريع للـ API: npm test
const assert = require('assert');
const { createApp } = require('./server');
const { fileStore } = require('./store');
const os = require('os'); const path = require('path');
const { createAdmin } = require('./admin');
const app = createApp(fileStore(path.join(os.tmpdir(), 'traveling-test-' + Date.now() + '.json')), createAdmin({ ADMIN_PASSWORD: 'test-password-123' }));
const server = app.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const j = (p, o) => fetch(base + p, o).then(async (r) => ({ s: r.status, b: await r.json() }));
  const post = (p, body) => j(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const c = await j('/api/cities'); assert.equal(c.s, 200); assert(c.b.cities.length >= 2);
    const body = { from: 'طنطا', to: 'الغردقة', date: c.b.dates[0], carType: 'comfort', passengers: 2 };
    const q = await post('/api/quote', body); assert.equal(q.s, 200); assert.equal(q.b.price, 1215);
    assert.equal((await post('/api/quote', { ...body, to: 'طنطا' })).s, 400);
    const b = await post('/api/bookings', body); assert.equal(b.s, 201); assert(/^TRV-/.test(b.b.reference));
    const g = await j('/api/bookings/' + b.b.reference); assert.equal(g.s, 200); assert.equal(g.b.price, 1215);
    assert.equal((await j('/api/bookings/NOPE')).s, 404);
    // لوحة الأدمن
    assert.equal((await j('/api/admin/bookings')).s, 401);
    const bad = await post('/api/admin/login', { password: 'wrong' }); assert.equal(bad.s, 401);
    const raw = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'test-password-123' }) });
    assert.equal(raw.status, 200);
    const cookie = raw.headers.get('set-cookie').split(';')[0];
    const list = await j('/api/admin/bookings', { headers: { cookie } }); assert.equal(list.s, 200); assert.equal(list.b.count, 1);
    assert.equal(list.b.bookings[0].reference, b.b.reference);
    assert.equal((await j('/api/admin/bookings?q=ZZZ', { headers: { cookie } })).b.count, 0);
    assert.equal((await j('/api/admin/bookings', { headers: { cookie: cookie.slice(0, -2) + 'xx' } })).s, 401);
    const off = createApp(fileStore(path.join(os.tmpdir(), 'x-' + Date.now())), createAdmin({}));
    const s2 = off.listen(0); const r2 = await fetch(`http://localhost:${s2.address().port}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"password":""}' }); assert.equal(r2.status, 503); s2.close();
    console.log('كل الاختبارات نجحت ✓');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { server.close(); }
});
