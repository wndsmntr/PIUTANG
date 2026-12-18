// Logika pengingat (tanpa Firebase), sama dengan perhitungan di aplikasi.
const rp = n => 'Rp ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const tc = s => String(s || '').toLowerCase().replace(/(^|[\s.(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const ymd = d => new Date(Date.parse(d + 'T00:00:00Z'));
const days = (a, b) => Math.round((ymd(a) - ymd(b)) / 864e5);
const addDays = (d, n) => new Date(ymd(d).getTime() + n * 864e5).toISOString().slice(0, 10);

/** invoices: dokumen Firestore; today: 'YYYY-MM-DD' (WIB). Mengembalikan null jika tidak ada yang perlu diingatkan. */
function compose(invoices, today, always = false) {
  const open = [];
  for (const i of invoices) {
    if (i.void) continue;
    const paid = (i.pays || []).reduce((s, p) => s + p.a, 0);
    const adj = (i.adj || []).reduce((s, a) => s + a.a, 0);
    const sisa = Math.max(0, i.amt - adj - paid);
    if (sisa > 0) open.push({ ...i, sisa });
  }
  const late = [], soon = [];
  for (const i of open) {
    if (!(i.term > 0)) continue;
    const left = days(addDays(i.date, i.term), today);
    if (left < 0) late.push(i); else if (left <= 3) soon.push(i);
  }
  const sum = l => l.reduce((s, i) => s + i.sisa, 0);
  if (!late.length && !soon.length && !always) return null;
  const parts = [];
  if (late.length) parts.push(`${late.length} invoice telat (${rp(sum(late))})`);
  if (soon.length) parts.push(`${soon.length} jatuh tempo 3 hari ke depan (${rp(sum(soon))})`);
  if (!parts.length) parts.push('Tidak ada invoice telat atau jatuh tempo dekat');
  const by = {};
  for (const i of [...late, ...soon]) by[i.name] = (by[i.name] || 0) + i.sisa;
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => tc(n));
  let body = parts.join(' · ') + `. Total sisa ${rp(sum(open))}.`;
  if (top.length) body += ` Terbesar: ${top.join(', ')}.`;
  return { title: 'Pengingat Piutang', body, late: late.length, soon: soon.length };
}
module.exports = { compose, rp };
