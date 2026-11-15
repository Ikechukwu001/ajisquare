"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search } from "lucide-react";
import DeleteProductButton from "@/components/admin/DeleteProductButton";
import { formatNaira, formatUsd } from "@/lib/utils/format";
import { stockStatus } from "@/lib/utils/inventory";
import { getMinQty, isPreorder } from "@/lib/utils/product";

const STATUS_FILTERS = [
  { value: "all", label: "All products" },
  { value: "in_stock", label: "In stock" },
  { value: "preorder", label: "Pre-order" },
  { value: "low", label: "Low or out of stock" },
  { value: "hidden", label: "Hidden from the shop" },
];

const selectClass =
  "border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-foreground";

function StockBadge({ product }) {
  if (isPreorder(product)) return <span className="text-accent">Pre-order</span>;
  const status = stockStatus(product.stock);
  if (status === "out") return <span className="text-red-600">Out of stock</span>;
  if (status === "low") return <span className="text-accent">Low ({product.stock})</span>;
  return <span>{product.stock}</span>;
}

export default function ProductsTable({ products, categories }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();

    return products.filter((p) => {
      if (category !== "all" && p.categoryId !== category) return false;

      if (status === "in_stock" && (isPreorder(p) || (Number(p.stock) || 0) <= 0)) return false;
      if (status === "preorder" && !isPreorder(p)) return false;
      if (status === "low" && (isPreorder(p) || stockStatus(p.stock) === "ok")) return false;
      if (status === "hidden" && p.available !== false) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (categoryName.get(p.categoryId) || "").toLowerCase().includes(q)
      );
    });
  }, [products, query, category, status, categoryName]);

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products"
            aria-label="Search products"
            className="w-full border border-border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-foreground"
          />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category" className={selectClass}>
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className={selectClass}>
          {STATUS_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>

      <p className="mt-4 text-sm text-muted">
        Showing {results.length} of {products.length} {products.length === 1 ? "product" : "products"}
      </p>

      {results.length === 0 ? (
        <p className="py-12 text-center text-muted">No products match your search or filters.</p>
      ) : (
        <div className="mt-3 overflow-x-auto border border-border bg-white">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="p-3 font-medium">Product</th>
                <th className="p-3 font-medium">Category</th>
                <th className="p-3 font-medium">Price</th>
                <th className="p-3 font-medium">Stock</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {results.map((p) => {
                const src = p.image || "/products/placeholder.svg";
                const minQty = getMinQty(p);
                return (
                  <tr key={p.id} className="border-b border-border last:border-0">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="relative h-[60px] w-12 shrink-0 overflow-hidden bg-border/40">
                          <Image src={src} alt="" fill sizes="48px" unoptimized={src.endsWith(".svg")} className="object-cover" />
                        </div>
                        <div>
                          <span className="font-medium">{p.name}</span>
                          {minQty > 1 && <p className="text-xs text-muted">Minimum order: {minQty}</p>}
                          {src.endsWith("placeholder.svg") && <p className="text-xs text-amber-700">No photo yet</p>}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-muted">{categoryName.get(p.categoryId) || "None"}</td>
                    <td className="p-3">
                      <p>{formatNaira(p.price)}</p>
                      {p.priceUsd != null && <p className="text-xs text-muted">{formatUsd(p.priceUsd)}</p>}
                    </td>
                    <td className="p-3"><StockBadge product={p} /></td>
                    <td className="p-3 text-xs">
                      {!p.available && <span className="mr-2 border border-border px-2 py-0.5">Hidden</span>}
                      {p.featured && <span className="border border-accent px-2 py-0.5 text-accent">Featured</span>}
                      {p.available && !p.featured && <span className="text-muted">Visible</span>}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-4">
                        <Link href={`/admin/products/${p.id}/edit`} className="hover:underline">Edit</Link>
                        <DeleteProductButton id={p.id} name={p.name} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}