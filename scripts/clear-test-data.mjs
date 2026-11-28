// Deletes ALL orders, payment attempts, and bulk requests. For use ONCE, before launch.
//
//   node --env-file=.env.local scripts/clear-test-data.mjs                          (only counts, deletes nothing)
//   node --env-file=.env.local scripts/clear-test-data.mjs --yes-delete-everything  (deletes)

import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Missing Firebase Admin variables. Run with --env-file=.env.local");
  process.exit(1);
}

initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = getFirestore();
const collections = ["orders", "payment_attempts", "bulk_requests"];
const confirmed = process.argv.includes("--yes-delete-everything");

for (const name of collections) {
  const count = (await db.collection(name).count().get()).data().count;
  console.log(`${name}: ${count}`);
}

if (!confirmed) {
  console.log("\nNothing was deleted. To delete all of the above, run again with --yes-delete-everything");
  process.exit(0);
}

for (const name of collections) {
  let removed = 0;
  for (;;) {
    const snap = await db.collection(name).limit(300).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += snap.size;
  }
  console.log(`Deleted ${removed} from ${name}`);
}
console.log("\nDone. Products and categories were not touched.");