import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { listOrders } from "@/lib/server/adminOrders";
import { LOW_STOCK_THRESHOLD } from "@/lib/utils/inventory";
import { getOffers } from "@/lib/utils/product";
import { amountPaidOf } from "@/lib/utils/orderPayment";

export async function getDashboardData() {
  const db = adminDb();

  const [orderCount, productCount, paidSnap, lowSnap, recentOrders] = await Promise.all([
    db.collection("orders").count().get(),
    db.collection("products").count().get(),
    // Only verified successful payments count as revenue
    // Fully paid orders and orders with a deposit paid (money has come in for both)
    db
      .collection("orders")
      .where("paymentStatus", "in", ["success", "partial"])
      .select("subtotal", "amountPaid", "paymentStatus", "fulfillmentStatus")
      .get(),
    db.collection("products").where("stock", "<=", LOW_STOCK_THRESHOLD).get(),
    listOrders(5),
  ]);

  // Cancelled orders are not counted as sales
  const paidOrders = paidSnap.docs.map((d) => d.data()).filter((o) => o.fulfillmentStatus !== "cancelled");
  // What has actually been paid so far, so a deposit counts as the deposit and not the whole order
  const confirmedRevenue = paidOrders.reduce((sum, o) => sum + amountPaidOf(o), 0);
  const depositOrderCount = paidOrders.filter((o) => o.paymentStatus === "partial").length;
  const outstandingBalance = paidOrders
    .filter((o) => o.paymentStatus === "partial")
    .reduce((sum, o) => sum + Math.max(0, (Number(o.subtotal) || 0) - amountPaidOf(o)), 0);

  // Only products that are sold in stock have a stock level to watch
  const lowStock = lowSnap.docs
    .filter((d) => getOffers(d.data()).stock.enabled)
    .map((d) => {
      const p = d.data();
      return {
        id: d.id,
        name: p.name || d.id,
        stock: Number(p.stock) || 0,
        hidden: p.available === false,
      };
    })
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));

  return {
    totalOrders: orderCount.data().count,
    totalProducts: productCount.data().count,
    confirmedRevenue,
    paidOrderCount: paidOrders.length,
    depositOrderCount,
    outstandingBalance,
    lowStock,
    recentOrders,
  };
}