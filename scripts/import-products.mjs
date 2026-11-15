// Adds or updates the products in scripts/products.json.
//
//   node --env-file=.env.local scripts/import-products.mjs --dry-run   (shows what would happen, writes nothing)
//   node --env-file=.env.local scripts/import-products.mjs             (does it)
//
// Safe to run again after you add photos or change the list:
// - New products are created.
// - Products that you have not edited in the admin are updated from the file.
// - Products you HAVE edited in the admin are never overwritten.
// - Photos that are not in public/products yet use a placeholder until you add them and run this again.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "..", "public");
const PLACEHOLDER = "/products/placeholder.svg";
const dryRun = process.argv.includes("--dry-run");

/* ---------- helpers ---------- */

const IMAGE_PATTERN = /^\/[A-Za-z0-9_\-./]+\.(jpe?g|png|webp|avif|gif|svg)$/i;

function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function fileExists(imagePath) {
  if (!imagePath || !IMAGE_PATTERN.test(imagePath) || imagePath.includes("..")) return false;
  return existsSync(path.join(publicDir, ...imagePath.split("/").filter(Boolean)));
}

const isWhole = (n, min = 0) => Number.isInteger(n) && n >= min;
const isList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim() !== "");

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

const categoryIds = new Set();
categories.forEach((c, i) => {
  const label = `Category #${i + 1} (${c?.name || "no name"})`;
  if (!c?.id || !/^[a-z0-9-]+$/.test(c.id)) problems.push(`${label}: "id" must be lowercase letters, numbers, and dashes.`);
  if (!c?.name || c.name.trim().length < 2) problems.push(`${label}: "name" is required.`);
  if (categoryIds.has(c?.id)) problems.push(`${label}: duplicate id "${c.id}".`);
  categoryIds.add(c?.id);
});

const slugs = new Set();
products.forEach((p, i) => {
  const label = `Product #${i + 1} (${p?.name || "no name"})`;
  const slug = p?.slug || slugify(p?.name || "");
  if (!p?.name || p.name.trim().length < 2) problems.push(`${label}: "name" is required.`);
  if (!slug) problems.push(`${label}: could not make a link from the name.`);
  if (slugs.has(slug)) problems.push(`${label}: another product has the same link "${slug}". Change the name.`);
  slugs.add(slug);
  if (!categoryIds.has(p?.category)) problems.push(`${label}: category "${p?.category}" is not in the categories list.`);
  if (!isWhole(p?.price, 1)) problems.push(`${label}: "price" must be a whole number of naira.`);
  if (p?.priceUsd != null && !(typeof p.priceUsd === "number" && p.priceUsd > 0)) problems.push(`${label}: "priceUsd" must be a number or left out.`);
  if (!["in_stock", "preorder"].includes(p?.availabilityType)) problems.push(`${label}: "availabilityType" must be "in_stock" or "preorder".`);
  if (!isWhole(p?.stock, 0)) problems.push(`${label}: "stock" must be a whole number (0 or more).`);
  if (!isWhole(p?.minOrderQty, 1) || p.minOrderQty > 99) problems.push(`${label}: "minOrderQty" must be 1 to 99.`);
  if (!isList(p?.colors ?? [])) problems.push(`${label}: "colors" must be a list of words.`);
  if (!isList(p?.sizes ?? [])) problems.push(`${label}: "sizes" must be a list of words.`);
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

/* ---------- do the work ---------- */

const existingCategories = new Set((await db.collection("categories").get()).docs.map((d) => d.id));
const missingImages = [];
let categoriesCreated = 0;
let created = 0;
let updated = 0;
let skipped = 0;
let imagesFound = 0;

const batch = db.batch();
const now = Timestamp.now();

for (const c of categories) {
  if (existingCategories.has(c.id)) continue;
  categoriesCreated++;
  const image = c.image && fileExists(c.image) ? c.image : PLACEHOLDER;
  if (c.image && image === PLACEHOLDER) missingImages.push(c.image);
  // Categories created here are permanent: the sample cleanup script never deletes them
  if (!dryRun) {
    batch.set(db.collection("categories").doc(c.id), { name: c.name.trim(), slug: c.id, order: c.order ?? 0, image });
  }
}

for (const p of products) {
  const id = p.slug || slugify(p.name);
  const ref = db.collection("products").doc(id);
  const snap = await ref.get();

  // A product you have edited in the admin belongs to you now
  if (snap.exists && snap.data().isSample !== true) {
    skipped++;
    console.log(`  skipped   ${p.name} (already edited in the admin)`);
    continue;
  }

  const hasImage = fileExists(p.image);
  if (hasImage) imagesFound++;
  else missingImages.push(p.image);

  const extra = (p.images || []).filter((img) => fileExists(img));

  const doc = {
    name: p.name.trim(),
    slug: id,
    description: (p.description || "").trim(),
    price: p.price,
    priceUsd: p.priceUsd ?? null,
    availabilityType: p.availabilityType,
    minOrderQty: p.minOrderQty,
    image: hasImage ? p.image : PLACEHOLDER,
    images: extra,
    categoryId: p.category,
    sizes: p.sizes || [],
    colors: p.colors || [],
    stock: p.availabilityType === "preorder" ? 0 : p.stock,
    featured: Boolean(p.featured),
    available: p.available !== false,
    // Marks it as an untouched starter product. Editing it in the admin removes this mark.
    isSample: true,
    createdAt: snap.exists ? snap.data().createdAt ?? now : now,
    updatedAt: now,
  };

  if (snap.exists) {
    updated++;
    console.log(`  updated   ${p.name}`);
  } else {
    created++;
    console.log(`  created   ${p.name}`);
  }
  if (!dryRun) batch.set(ref, doc);
}

if (!dryRun) await batch.commit();

console.log("\n" + (dryRun ? "DRY RUN, nothing was written.\n" : "Done.\n"));
console.log(`Categories created: ${categoriesCreated} (${categories.length - categoriesCreated} already existed)`);
console.log(`Products: ${created} created, ${updated} updated, ${skipped} skipped`);
console.log(`Photos found: ${imagesFound} of ${products.length}`);

const uniqueMissing = [...new Set(missingImages)];
if (uniqueMissing.length) {
  console.log("\nAdd these photo files to the public folder, then run the script again:");
  uniqueMissing.forEach((m) => console.log("  public" + m));
}