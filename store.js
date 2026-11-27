// طبقة التخزين: Postgres لو فيه DATABASE_URL، وإلا ملف JSON (للتجربة على جهازك بس).
const fs = require('fs');
const path = require('path');

function fileStore(file) {
  const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  return {
    kind: 'json-file',
    async init() {},
    async insert(b) {
      const all = load();
      if (all[b.reference]) return false;
      all[b.reference] = b;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
      fs.renameSync(tmp, file);
      return true;
    },
    async get(ref) { return load()[ref] || null; },
    async list(q) {
      const term = String(q || '').trim().toUpperCase();
      return Object.values(load())
        .filter((b) => !term || b.reference.toUpperCase().includes(term))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 500);
    },
  };
}

function pgStore(pool) {
  const toBooking = (r) => ({
    reference: r.reference, from: r.from_city, to: r.to_city, date: r.travel_date,
    carType: r.car_type, carLabel: r.car_label, passengers: Number(r.passengers),
    price: Number(r.price), currency: r.currency, fixed: true, status: r.status, demo: true,
    createdAt: new Date(r.created_at).toISOString(),
  });
  return {
    kind: 'postgres',
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS bookings (
        reference text PRIMARY KEY,
        from_city text NOT NULL,
        to_city text NOT NULL,
        travel_date text NOT NULL,
        car_type text NOT NULL,
        car_label text NOT NULL,
        passengers integer NOT NULL,
        price integer NOT NULL,
        currency text NOT NULL,
        status text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    },
    async insert(b) {
      try {
        await pool.query(
          `INSERT INTO bookings (reference, from_city, to_city, travel_date, car_type, car_label, passengers, price, currency, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [b.reference, b.from, b.to, b.date, b.carType, b.carLabel, b.passengers, b.price, b.currency, b.status]);
        return true;
      } catch (e) {
        if (e && e.code === '23505') return false; // رقم حجز مكرر، هنجرب رقم تاني
        throw e;
      }
    },
    async get(ref) {
      const r = await pool.query('SELECT * FROM bookings WHERE reference = $1', [ref]);
      return r.rows[0] ? toBooking(r.rows[0]) : null;
    },
    async list(q) {
      const term = String(q || '').trim().toUpperCase().replace(/[\\%_]/g, '');
      const r = term
        ? await pool.query('SELECT * FROM bookings WHERE UPPER(reference) LIKE $1 ORDER BY created_at DESC LIMIT 500', ['%' + term + '%'])
        : await pool.query('SELECT * FROM bookings ORDER BY created_at DESC LIMIT 500');
      return r.rows.map(toBooking);
    },
  };
}

function defaultStore() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 15000 });
    return pgStore(pool);
  }
  return fileStore(path.join(__dirname, 'data', 'bookings.json'));
}

module.exports = { fileStore, pgStore, defaultStore };
