// الواجهة بتكلم الـ API في كل خطوة. مفيش حسابات أسعار هنا.
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('ar-EG', { useGrouping: false });
const dayFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });
const longFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
const parseDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };

const state = { meta: null, from: null, to: null, date: null, carType: null, passengers: 2, quote: null };
let quoteSeq = 0;

async function api(path, opts) {
  const res = await fetch(path, opts && { method: opts.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(opts.body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حصلت مشكلة، حاول تاني');
  return data;
}

function chips(containerId, items, key) {
  const box = $(containerId);
  box.innerHTML = '';
  items.forEach(({ value, label }) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = label;
    b.setAttribute('aria-pressed', String(state[key] === value));
    b.addEventListener('click', () => { state[key] = value; renderChips(); refreshQuote(); });
    box.appendChild(b);
  });
}
function renderChips() {
  const m = state.meta;
  chips('from', m.cities.map((c) => ({ value: c, label: c })), 'from');
  chips('to', m.cities.map((c) => ({ value: c, label: c })), 'to');
  chips('date', m.dates.map((d) => ({ value: d, label: dayFmt.format(parseDay(d)) })), 'date');
  chips('car', m.carTypes.map((c) => ({ value: c.id, label: c.label })), 'carType');
  $('carnote').textContent = m.carTypes.find((c) => c.id === state.carType).note;
  $('paxn').textContent = nf.format(state.passengers);
  $('less').disabled = state.passengers <= 1;
  $('more').disabled = state.passengers >= m.maxPassengers;
}

async function refreshQuote() {
  const seq = ++quoteSeq;
  const price = $('price'); const err = $('error'); const book = $('book');
  err.hidden = true;
  if (state.from === state.to) {
    state.quote = null; price.className = 'price err'; price.textContent = 'اختار وجهتين مختلفتين'; book.disabled = true; return;
  }
  price.className = 'price big'; price.textContent = '...'; book.disabled = true;
  try {
    const q = await api('/api/quote', { method: 'POST', body: { from: state.from, to: state.to, date: state.date, carType: state.carType, passengers: state.passengers } });
    if (seq !== quoteSeq) return;
    state.quote = q; price.textContent = `${nf.format(q.price)} ${q.currency} ثابت`; book.disabled = false;
  } catch (e) {
    if (seq !== quoteSeq) return;
    state.quote = null; price.className = 'price err'; price.textContent = '—'; err.textContent = e.message; err.hidden = false;
  }
}

function summary(b, totalLabel) {
  const pax = b.passengers > 2 ? 'ركاب' : b.passengers === 2 ? 'راكبان' : 'راكب';
  const rows = [['المسار', `${b.from} إلى ${b.to}`], ['الموعد', longFmt.format(parseDay(b.date))], ['السيارة', `${b.carLabel}، ${nf.format(b.passengers)} ${pax}`], [totalLabel, `${nf.format(b.price)} ${b.currency} ثابت`]];
  return rows.map(([k, v], i) => `<div><dt>${k}</dt><dd${i === 3 ? ' class="price"' : ''}>${v}</dd></div>`).join('');
}
function show(step) { $('form').hidden = step !== 'form'; $('review').hidden = step !== 'review'; $('done').hidden = step !== 'done'; }

async function init() {
  state.meta = await api('/api/cities');
  const m = state.meta;
  state.from = m.cities[0]; state.to = m.cities[Math.min(2, m.cities.length - 1)];
  state.date = m.dates[0]; state.carType = m.carTypes[0].id;
  renderChips(); refreshQuote();

  $('swap').addEventListener('click', () => { [state.from, state.to] = [state.to, state.from]; renderChips(); refreshQuote(); });
  $('less').addEventListener('click', () => { state.passengers--; renderChips(); refreshQuote(); });
  $('more').addEventListener('click', () => { state.passengers++; renderChips(); refreshQuote(); });
  $('book').addEventListener('click', () => { if (!state.quote) return; $('reviewSum').innerHTML = summary(state.quote, 'الإجمالي'); show('review'); });
  $('edit').addEventListener('click', () => show('form'));
  $('again').addEventListener('click', () => { show('form'); refreshQuote(); });
  $('confirm').addEventListener('click', async () => {
    const btn = $('confirm'); btn.disabled = true;
    try {
      const b = await api('/api/bookings', { method: 'POST', body: { from: state.from, to: state.to, date: state.date, carType: state.carType, passengers: state.passengers } });
      $('ref').textContent = b.reference; $('doneSum').innerHTML = summary(b, 'السعر'); show('done');
    } catch (e) { show('form'); $('error').textContent = e.message; $('error').hidden = false; }
    finally { btn.disabled = false; }
  });

  $('lookupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('lookupOut'); const ref = $('lookupInput').value.trim();
    if (!ref) return;
    out.hidden = false;
    try {
      const b = await api('/api/bookings/' + encodeURIComponent(ref));
      out.innerHTML = `<p class="p">رقم الحجز <bdi class="code">${b.reference}</bdi> · مؤكد</p><dl class="sum">${summary(b, 'السعر')}</dl>`;
    } catch (err) { out.textContent = err.message; }
  });
}
init().catch(() => { $('price').textContent = 'السيرفر مش شغال. شغّله بـ npm start'; });
