import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import Container from "@/components/ui/Container";
import ProductGallery from "@/components/store/ProductGallery";
import AddToCart from "@/components/store/AddToCart";
import { getCategories, getProduct } from "@/lib/server/catalog";
import { getMinQty } from "@/lib/utils/product";
import { policies } from "@/lib/config/policies";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const product = await getProduct(id).catch(() => null);
  return { title: product?.name || "Product" };
}

export default async function ProductPage({ params }) {
  const { id } = await params;

  const product = await getProduct(id);
  if (!product || !product.available) notFound();

  const categories = await getCategories().catch(() => []);
  const category = categories.find((c) => c.id === product.categoryId);

  const images = [product.image, ...(product.images || [])].filter(Boolean);
  const uniqueImages = [...new Set(images)];

  const minQty = getMinQty(product);

  return (
    <Container className="py-8 sm:py-12">
      <Link href="/marketplace" className="inline-flex items-center gap-1 text-sm text-muted hover:text-accent">
        <ChevronLeft size={16} /> Back to shop
      </Link>

      <div className="mt-6 grid gap-10 md:grid-cols-2">
        <ProductGallery images={uniqueImages} name={product.name} />

        <div>
          {category && (
            <Link
              href={`/marketplace?category=${category.id}`}
              className="text-xs uppercase tracking-[0.2em] text-accent hover:underline"
            >
              {category.name}
            </Link>
          )}
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl">{product.name}</h1>

          {minQty > 1 && <p className="mt-2 text-sm text-muted">Minimum order: {minQty}</p>}

          {product.description && <p className="mt-5 whitespace-pre-line leading-relaxed text-muted">{product.description}</p>}

          {/* Prices and availability for each way of buying are shown here */}
          <AddToCart product={product} />

          <p className="mt-8 border-t border-border pt-4 text-sm text-muted">
            You pay for your items in Naira. Shipping is included in the price. A separate waybill fee is paid after
            your order arrives in Nigeria.
          </p>
          <ul className="mt-3 space-y-1 text-sm text-muted">
            <li>
              <strong className="font-medium text-foreground">Pre-order items:</strong> {policies.preorderTime} to arrive in Nigeria after payment
            </li>
            <li>
              <strong className="font-medium text-foreground">Ready items within Lagos:</strong> {policies.readyLagosTime}
            </li>
            <li>
              <strong className="font-medium text-foreground">Ready items outside Lagos:</strong> {policies.readyOutsideLagosTime}
            </li>
          </ul>
        </div>
      </div>
    </Container>
  );
}