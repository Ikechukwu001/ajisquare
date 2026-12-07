// Adds or updates the products in scripts/products.json and removes the old starter samples.
//
//   node --env-file=.env.local scripts/import-products.mjs --dry-run   (shows what would happen, writes nothing)
//   node --env-file=.env.local scripts/import-products.mjs
//
// Safe to run again. A product is only updated from the file while nobody has changed it in the admin
// (or sold it). Anything the owner edits or adds herself is never overwritten or deleted.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "..", "public");
const PLACEHOLDER = "/products/placeholder.svg";
const dryRun = process.argv.includes("--dry-run");
const IMAGE_PATTERN = /^\/[A-Za-z0-9_\-./]+\.(jpe?g|png|webp|avif|gif|svg)$/i;

const slugify = (text) =>
  String(text).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

const fileExists = (p) =>
  Boolean(p) && IMAGE_PATTERN.test(p) && !p.includes("..") && existsSync(path.join(publicDir, ...p.split("/").filter(Boolean)));

const isWhole = (n, min = 0) => Number.isInteger(n) && n >= min;
const isList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim() !== "");
const offerOk = (o, unlimitedAllowed) =>
  o &&
  isWhole(o.price, 1) &&
  (o.priceUsd == null || (typeof o.priceUsd === "number" && o.priceUsd > 0)) &&
  (unlimitedAllowed && o.quantity == null ? true : isWhole(o.quantity, 0));

/* ---------- read and check the file ---------- */

let data;
try {
  data = JSON.parse(readFileSync(path.join(here, "products.json"), "utf8"));
} catch (err) {
  console.error("Could not read scripts/products.json:", err.message);
  process.exit(1);
}

const categories = Array.isArray(data.categories) ? data.categories : [];
const products = Array.isArray(data.products) ? data.products : [];
const problems = [];

const categoryIds = new Set(categories.map((c) => c?.id));
categories.forEach((c, i) => {
  if (!c?.id || !/^[a-z0-9-]+$/.test(c.id)) problems.push(`Category #${i + 1}: "id" must be lowercase letters, numbers, and dashes.`);
  if (!c?.name || c.name.trim().length < 2) problems.push(`Category #${i + 1}: "name" is required.`);
});

const slugs = new Set();
products.forEach((p, i) => {
  const label = `Product #${i + 1} (${p?.name || "no name"})`;
  const slug = p?.slug || slugify(p?.name || "");
  if (!p?.name || p.name.trim().length < 2) problems.push(`${label}: "name" is required.`);
  if (!slug || slugs.has(slug)) problems.push(`${label}: needs a unique name.`);
  slugs.add(slug);
  if (!categoryIds.has(p?.category)) problems.push(`${label}: category "${p?.category}" is not in the categories list.`);
  if (!p?.inStock && !p?.preorder) problems.push(`${label}: needs "inStock", "preorder", or both.`);
  if (p?.inStock && !offerOk(p.inStock, false)) problems.push(`${label}: "inStock" needs a whole-naira price and a whole quantity.`);
  if (p?.preorder && !offerOk(p.preorder, true)) problems.push(`${label}: "preorder" needs a whole-naira price (quantity can be null for no limit).`);
  if (p?.depositAmount != null && (!isWhole(p.depositAmount, 1) || !p?.preorder || p.depositAmount >= p.preorder.price))
    problems.push(`${label}: "depositAmount" must be a whole-naira amount below the pre-order price.`);
  if (!isWhole(p?.minOrderQty, 1) || p.minOrderQty > 99) problems.push(`${label}: "minOrderQty" must be 1 to 99.`);
  if (!isList(p?.colors ?? []) || !isList(p?.sizes ?? [])) problems.push(`${label}: "colors" and "sizes" must be lists of words.`);
  if (!IMAGE_PATTERN.test(p?.image || "")) problems.push(`${label}: "image" must look like /products/name.jpg`);
});

if (problems.length) {
  console.error("Please fix these in scripts/products.json first:\n");
  problems.forEach((p) => console.error(" - " + p));
  process.exit(1);
}

/* ---------- connect ---------- */

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Missing Firebase Admin variables. Run with: node --env-file=.env.local scripts/import-products.mjs");
  process.exit(1);
}

initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = getFirestore();

const existingProducts = new Map((await db.collection("products").get()).docs.map((d) => [d.id, d]));
const existingCategories = new Map((await db.collection("categories").get()).docs.map((d) => [d.id, d]));

const batch = db.batch();
const now = Timestamp.now();
const missingImages = new Set();
const stats = { created: 0, updated: 0, skipped: 0, removedProducts: 0, removedCategories: 0, categoriesCreated: 0 };

/* ---------- categories ---------- */

for (const c of categories) {
  if (existingCategories.has(c.id)) continue;
  stats.categoriesCreated++;
  const image = c.image && fileExists(c.image) ? c.image : PLACEHOLDER;
  if (!dryRun) batch.set(db.collection("categories").doc(c.id), { name: c.name.trim(), slug: c.id, order: c.order ?? 0, image });
}

/* ---------- products ---------- */

const keepIds = new Set();
for (const p of products) {
  const id = p.slug || slugify(p.name);
  keepIds.add(id);

  const existing = existingProducts.get(id);
  if (existing) {
    const d = existing.data();
    // Untouched = created by this script and not changed since (an admin edit or a sale changes updatedAt)
    const untouched = d.importedAt && d.updatedAt && d.importedAt.isEqual(d.updatedAt);
    if (!untouched) {
      // Nothing else is changed, but a missing part-payment deposit is filled in from the file
      const missingDeposit = d.depositAmount == null && p.depositAmount != null && p.preorder && d.preorderEnabled !== false;
      if (missingDeposit && p.depositAmount < (d.preorderPrice ?? p.preorder.price)) {
        stats.skipped++;
        console.log(`  deposit   ${p.name} (kept your edits, added the ₦${p.depositAmount.toLocaleString()} deposit)`);
        if (!dryRun) batch.update(existing.ref, { depositAmount: p.depositAmount });
      } else {
        stats.skipped++;
        console.log(`  skipped   ${p.name} (changed in the admin or already sold)`);
      }
      continue;
    }
  }

  const hasImage = fileExists(p.image);
  if (!hasImage) missingImages.add(p.image);

  const s = p.inStock;
  const o = p.preorder;
  const doc = {
    name: p.name.trim(),
    slug: id,
    description: (p.description || "").trim(),
    // Main option first, so everything that reads the older fields keeps working
    price: s ? s.price : o.price,
    priceUsd: (s ? s.priceUsd : o.priceUsd) ?? null,
    availabilityType: s ? "in_stock" : "preorder",
    stockEnabled: Boolean(s),
    stock: s ? s.quantity : 0,
    preorderEnabled: Boolean(o),
    preorderPrice: o ? o.price : null,
    preorderPriceUsd: o ? (o.priceUsd ?? null) : null,
    preorderQty: o ? (o.quantity ?? null) : null,
    depositAmount: o && p.depositAmount != null ? p.depositAmount : null,
    minOrderQty: p.minOrderQty,
    image: hasImage ? p.image : PLACEHOLDER,
    images: (p.images || []).filter(fileExists),
    categoryId: p.category,
    sizes: p.sizes || [],
    colors: p.colors || [],
    featured: Boolean(p.featured),
    available: p.available !== false,
    createdAt: existing ? existing.data().createdAt ?? now : now,
    updatedAt: now,
    importedAt: now,
  };

  if (existing) {
    stats.updated++;
    console.log(`  updated   ${p.name}`);
  } else {
    stats.created++;
    console.log(`  created   ${p.name}`);
  }
  if (!dryRun) batch.set(db.collection("products").doc(id), doc);
}

/* ---------- remove the old starter samples (only ones nobody has touched) ---------- */

for (const [id, d] of existingProducts) {
  if (!keepIds.has(id) && d.data().isSample === true) {
    stats.removedProducts++;
    console.log(`  removed   ${d.data().name} (old sample)`);
    if (!dryRun) batch.delete(d.ref);
  }
}
for (const [id, d] of existingCategories) {
  if (!categoryIds.has(id) && d.data().isSample === true) {
    stats.removedCategories++;
    console.log(`  removed   category ${d.data().name} (old sample)`);
    if (!dryRun) batch.delete(d.ref);
  }
}

if (!dryRun) await batch.commit();

/* ---------- summary ---------- */

console.log("\n" + (dryRun ? "DRY RUN, nothing was written.\n" : "Done.\n"));
console.log(`Products: ${stats.created} created, ${stats.updated} updated, ${stats.skipped} skipped, ${stats.removedProducts} old samples removed`);
console.log(`Categories: ${stats.categoriesCreated} created, ${stats.removedCategories} old samples removed`);

const leftovers = [...existingProducts]
  .filter(([id, d]) => !keepIds.has(id) && d.data().isSample !== true)
  .map(([, d]) => d.data().name);
if (leftovers.length) {
  console.log("\nThese other products are still in your shop (not from this file). Delete any test ones in the admin:");
  leftovers.forEach((n) => console.log("  - " + n));
}

if (missingImages.size) {
  console.log("\nAdd these photo files to the public folder:");
  [...missingImages].forEach((m) => console.log("  public" + m));
}