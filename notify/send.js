// Dijalankan oleh GitHub Actions setiap pagi: membaca Firestore dan mengirim notifikasi ke semua perangkat terdaftar.
const admin = require('firebase-admin');
const { compose } = require('./compose');

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();

(async () => {
  const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);   // tanggal WIB
  const invoices = (await db.collection('invoices').get()).docs.map(d => d.data());
  const msg = compose(invoices, today, process.env.ALWAYS === '1');
  if (!msg) return console.log('Tidak ada yang perlu diingatkan hari ini.');
  const devs = (await db.collection('devices').get()).docs;
  const tokens = [...new Set(devs.map(d => d.data().token).filter(Boolean))];
  if (!tokens.length) return console.log('Belum ada perangkat yang mengaktifkan notifikasi.');
  console.log(`Mengirim ke ${tokens.length} perangkat: ${msg.body}`);
  const stale = [];
  for (let k = 0; k < tokens.length; k += 500) {
    const batch = tokens.slice(k, k + 500);
    const res = await admin.messaging().sendEachForMulticast({
      tokens: batch,
      data: { title: msg.title, body: msg.body },
      webpush: { headers: { Urgency: 'high', TTL: '43200' } },
    });
    res.responses.forEach((r, j) => {
      if (!r.success) {
        console.log('Gagal:', r.error && r.error.code);
        if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test((r.error && r.error.code) || '')) stale.push(batch[j]);
      }
    });
    console.log(`Terkirim: ${res.successCount}, gagal: ${res.failureCount}`);
  }
  for (const t of stale) {
    const q = await db.collection('devices').where('token', '==', t).get();
    q.forEach(d => d.ref.delete());
  }
})().catch(e => { console.error(e); process.exit(1); });
