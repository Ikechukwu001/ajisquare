// Deletes ALL orders and their payment records, so the store starts fresh. Products are NOT touched.
//
//   node --env-file=.env.local scripts/clear-orders.mjs          (only counts, deletes nothing)
//   node --env-file=.env.local scripts/clear-orders.mjs --yes    (really deletes)
//
// Add --bulk to also clear bulk procurement requests.
// Run it against the project your live site uses: it only reaches the Firebase project in .env.local.

import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const yes = process.argv.includes("--yes");
const collections = ["orders", "payment_attempts", "gateway_sessions"];
if (process.argv.includes("--bulk")) collections.push("bulk_requests");

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Missing Firebase Admin variables. Run with: node --env-file=.env.local scripts/clear-orders.mjs");
  process.exit(1);
}

initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = getFirestore();
console.log(`Firebase project: ${projectId}`);

for (const name of collections) {
  let total = 0;
  for (;;) {
    const snap = await db.collection(name).limit(400).get();
    if (snap.empty) break;
    total += snap.size;
    if (!yes) {
      // Counting only: stop after the first page and use a full count instead
      total = (await db.collection(name).count().get()).data().count;
      break;
    }
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  console.log(`${name}: ${yes ? "deleted" : "found"} ${total}`);
}

console.log(yes ? "Done. Orders are cleared." : "Nothing was deleted. Run again with --yes to delete.");
