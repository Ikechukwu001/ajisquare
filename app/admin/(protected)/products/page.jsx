import Link from "next/link";
import Container from "@/components/ui/Container";
import ProductsTable from "@/components/admin/ProductsTable";
import { requireAdmin } from "@/lib/server/adminAuth";
import { getCategories, getProducts } from "@/lib/server/catalog";
import { stockStatus } from "@/lib/utils/inventory";
import { isPreorder } from "@/lib/utils/product";

export const metadata = { title: "Products" };

export default async function AdminProductsPage() {
  await requireAdmin();

  const [products, categories] = await Promise.all([
    getProducts({ includeUnavailable: true }),
    getCategories(),
  ]);

  // Pre-order items don't track stock
  const tracked = products.filter((p) => !isPreorder(p));
  const outCount = tracked.filter((p) => stockStatus(p.stock) === "out").length;
  const lowCount = tracked.filter((p) => stockStatus(p.stock) === "low").length;

  return (
    <Container className="py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl">Products</h1>
          <p className="mt-2 text-sm text-muted">
            {products.length} {products.length === 1 ? "product" : "products"}
            {lowCount > 0 && ` · ${lowCount} low on stock`}
            {outCount > 0 && ` · ${outCount} out of stock`}
          </p>
        </div>
        <Link
          href="/admin/products/new"
          className="bg-foreground px-6 py-2.5 text-sm uppercase tracking-wider text-white hover:bg-accent"
        >
          Add product
        </Link>
      </div>

      {products.length === 0 ? (
        <p className="mt-12 text-center text-muted">No products yet. Add your first product to get started.</p>
      ) : (
        <div className="mt-8">
          <ProductsTable products={products} categories={categories} />
        </div>
      )}
    </Container>
  );
}