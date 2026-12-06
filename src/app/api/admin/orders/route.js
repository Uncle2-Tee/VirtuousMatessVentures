import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, hasValidAdminSession } from "../../../../lib/admin-auth";
import { restoreReservedProductStock } from "../../../../lib/inventory";
import { ORDER_STATUSES } from "../../../../lib/order-status";
import { PAYMENT_STATUSES } from "../../../../lib/payment-status";
import { prisma } from "../../../../lib/prisma";

export const runtime = "nodejs";

async function requireAdmin() {
  const cookieStore = await cookies();
  return hasValidAdminSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
}

function orderToApi(order) {
  return {
    id: order.id,
    user_id: order.userId,
    status: order.status,
    payment_status: order.paymentStatus,
    payment_method: order.paymentMethod,
    items: order.items,
    subtotal: Number(order.subtotal),
    shipping: Number(order.shipping),
    total: Number(order.total),
    customer_name: order.customerName,
    customer_email: order.customerEmail,
    phone: order.phone,
    shipping_address: order.shippingAddress,
    created_at: order.createdAt.toISOString(),
  };
}

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  try {
    const orders = await prisma.order.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return NextResponse.json({ orders: orders.map(orderToApi) });
  } catch (error) {
    console.error("Admin could not load customer orders:", error);
    return NextResponse.json({ error: "Could not load orders from the database." }, { status: 503 });
  }
}

export async function PATCH(request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });
  let orderId;
  let status;
  let paymentStatus;
  try {
    ({ orderId, status, paymentStatus } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid order update." }, { status: 400 });
  }
  const updatesOrderStatus = typeof status !== "undefined";
  const updatesPaymentStatus = typeof paymentStatus !== "undefined";
  if (typeof orderId !== "string" || !orderId || updatesOrderStatus === updatesPaymentStatus
    || (updatesOrderStatus && !ORDER_STATUSES.has(status))
    || (updatesPaymentStatus && !PAYMENT_STATUSES.has(paymentStatus))) {
    return NextResponse.json({ error: "Provide an order and exactly one valid order or payment status." }, { status: 400 });
  }

  try {
    const order = await prisma.$transaction(async (database) => {
      const current = await database.order.findUnique({
        where: { id: orderId },
        select: { status: true, items: true },
      });
      if (!current) return null;
      if (updatesPaymentStatus) {
        return database.order.update({ where: { id: orderId }, data: { paymentStatus } });
      }

      if (current.status === "awaiting_momo_payment" && status === "cancelled") {
        const updated = await database.order.updateMany({
          where: { id: orderId, status: "awaiting_momo_payment" },
          data: { status },
        });
        if (updated.count === 0) return database.order.findUnique({ where: { id: orderId } });
        await restoreReservedProductStock(database, current.items);
        return database.order.findUnique({ where: { id: orderId } });
      }

      return database.order.update({ where: { id: orderId }, data: { status } });
    });
    if (!order) return NextResponse.json({ error: "Order was not found." }, { status: 404 });
    return NextResponse.json({ order: orderToApi(order) });
  } catch (error) {
    if (error.code === "P2025") return NextResponse.json({ error: "Order was not found." }, { status: 404 });
    console.error("Admin could not update customer order:", error);
    return NextResponse.json({ error: "Could not update the order status." }, { status: 500 });
  }
}
