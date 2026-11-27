// اختبار سريع للـ API: npm test
const assert = require('assert');
const { createApp } = require('./server');
const { fileStore } = require('./store');
const os = require('os'); const path = require('path');
const app = createApp(fileStore(path.join(os.tmpdir(), 'traveling-test-' + Date.now() + '.json')));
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
    console.log('كل الاختبارات نجحت ✓');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { server.close(); }
});
