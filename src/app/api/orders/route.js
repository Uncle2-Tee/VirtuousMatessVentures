import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "../../../lib/customer-auth";
import { InsufficientStockError, reserveProductStock } from "../../../lib/inventory";
import { isTransientDatabaseError } from "../../../lib/database-retry";
import { prisma } from "../../../lib/prisma";
import { getPriceForProductSize } from "../../../lib/products";
import { DELIVERY_FEE } from "../../../lib/pricing";

export const runtime = "nodejs";

const MAX_ORDER_TOTAL_CENTS = 9_999_999_999;

class UnavailableProductError extends Error {}
class InvalidProductSizeError extends Error {}
class OrderAmountLimitError extends Error {}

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

export async function GET(request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to view your orders." }, { status: 401 });
  try {
    const orders = await prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ orders: orders.map(orderToApi) });
  } catch (error) {
    console.error("Could not load customer orders:", error);
    return NextResponse.json({ error: "Could not load your orders." }, { status: 503 });
  }
}

export async function POST(request) {
  const user = await getAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: "Sign in before placing an order." }, { status: 401 });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "Orders are unavailable because the database is not configured." }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid checkout details." }, { status: 400 });
  }
  const { items, customerName, customerEmail, phone, shippingAddress, city } = body || {};
  if (!Array.isArray(items) || items.length < 1 || items.length > 20
    || items.some((item) => !item || typeof item.productId !== "string" || !item.productId.trim()
      || (item.size !== undefined && (typeof item.size !== "string" || !item.size.trim() || item.size.length > 100))
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)
    || new Set(items.map((item) => JSON.stringify([item.productId, item.size || ""]))).size !== items.length
    || typeof customerName !== "string" || customerName.trim().length < 2 || customerName.trim().length > 120
    || typeof customerEmail !== "string" || customerEmail.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())
    || typeof phone !== "string" || phone.trim().length < 7 || phone.trim().length > 30
    || typeof shippingAddress !== "string" || shippingAddress.trim().length < 8 || shippingAddress.trim().length > 1000
    || typeof city !== "string" || city.trim().length < 2 || city.trim().length > 120) {
    return NextResponse.json({ error: "Provide valid cart, contact, and delivery details." }, { status: 400 });
  }

  try {
    const order = await prisma.$transaction(async (database) => {
      const productIds = [...new Set(items.map((item) => item.productId))];
      const products = await database.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, price: true, image: true, size: true, sizePrices: true, category: true },
      });
      if (products.length !== productIds.length) {
        throw new UnavailableProductError("One or more cart products are no longer available. Refresh your cart and try again.");
      }

      const productsById = new Map(products.map((product) => [product.id, product]));
      let subtotalCents = 0;
      const orderItems = items.map(({ productId, size, quantity }) => {
        const product = productsById.get(productId);
        const selectedSize = size || product.size;
        const price = getPriceForProductSize(product, selectedSize);
        if (price === null) {
          throw new InvalidProductSizeError("One or more selected sizes are no longer available. Refresh your cart and try again.");
        }

        const priceCents = Math.round(price * 100);
        const lineTotalCents = priceCents * quantity;
        subtotalCents += lineTotalCents;
        return {
          product_id: product.id,
          name: product.name,
          category: product.category,
          size: selectedSize,
          image: product.image,
          price: priceCents / 100,
          quantity,
          line_total: lineTotalCents / 100,
        };
      });

      const shippingCents = Math.round(DELIVERY_FEE * 100);
      const totalCents = subtotalCents + shippingCents;
      if (!Number.isSafeInteger(totalCents) || totalCents < 1 || totalCents > MAX_ORDER_TOTAL_CENTS) {
        throw new OrderAmountLimitError("The order total is outside the supported amount.");
      }

      const reservedQuantities = new Map();
      for (const { productId, quantity } of items) {
        reservedQuantities.set(productId, (reservedQuantities.get(productId) || 0) + quantity);
      }
      await reserveProductStock(database, [...reservedQuantities].map(([productId, quantity]) => ({ productId, quantity })));
      const createdOrder = await database.order.create({
        data: {
          userId: user.id,
          status: "awaiting_momo_payment",
          paymentStatus: "pending",
          paymentMethod: "momo",
          items: orderItems,
          subtotal: (subtotalCents / 100).toFixed(2),
          shipping: (shippingCents / 100).toFixed(2),
          total: (totalCents / 100).toFixed(2),
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim().toLowerCase(),
          phone: phone.trim(),
          shippingAddress: `${shippingAddress.trim()}\nCity / town: ${city.trim()}`,
        },
      });

      const customer = await database.customerProfile.findUnique({
        where: { id: user.id },
        select: { cart: true },
      });
      if (Array.isArray(customer?.cart)) {
        const purchasedQuantities = new Map(orderItems.map((item) => [
          JSON.stringify([item.product_id, item.size]),
          item.quantity,
        ]));
        const remainingCart = customer.cart.flatMap((item) => {
          const defaultSize = productsById.get(item?.productId)?.size;
          const key = JSON.stringify([item?.productId, item?.size || defaultSize || ""]);
          const purchasedQuantity = purchasedQuantities.get(key) || 0;
          if (!purchasedQuantity || !Number.isInteger(item?.quantity)) return [item];
          const quantity = item.quantity - purchasedQuantity;
          purchasedQuantities.set(key, Math.max(0, purchasedQuantity - item.quantity));
          return quantity > 0 ? [{ ...item, quantity }] : [];
        });
        await database.customerProfile.update({
          where: { id: user.id },
          data: { cart: remainingCart },
        });
      }

      return createdOrder;
    }, { maxWait: 10_000, timeout: 15_000 });

    return NextResponse.json({ orderId: order.id }, { status: 201 });
  } catch (error) {
    if (error instanceof InsufficientStockError
      || error instanceof UnavailableProductError
      || error instanceof InvalidProductSizeError
      || error instanceof OrderAmountLimitError) {
      const status = error instanceof OrderAmountLimitError ? 400 : 409;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("Could not place customer order:", error);
    if (error?.code === "P2028") {
      return NextResponse.json({ error: "Order processing was interrupted. Check My Orders before trying again." }, { status: 503 });
    }
    if (isTransientDatabaseError(error)) {
      return NextResponse.json({ error: "Orders are temporarily unavailable. Please try again in a moment." }, { status: 503 });
    }
    if (error?.code === "P2021" || error?.code === "P2022") {
      return NextResponse.json({ error: "Orders are unavailable because the database schema is out of date." }, { status: 503 });
    }
    return NextResponse.json({ error: "Could not place your order. Please try again." }, { status: 500 });
  }
}
