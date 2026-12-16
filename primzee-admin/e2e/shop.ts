import type { APIRequestContext } from "@playwright/test";

export const API = "http://localhost:8000/api/v1";
export const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:5173" };

/** A paid card order straight through the shop API and the test gateway: it lands in "To pack". */
export async function paidOrder(request: APIRequestContext): Promise<string> {
  const app = { "X-Client": "primzee-app/1.0.0 (ios)" };
  const product = await (await request.get(`${API}/store/products/puralenses-velvet-cocoa`, { headers: app })).json();
  const sku = product.variants[0].skus.find((s: { quantity_available: number }) => s.quantity_available > 0);
  const cart = await request.post(`${API}/store/cart/items`, {
    headers: app,
    data: { items: [{ sku_code: sku.sku_code, quantity: 1 }] },
  });
  const token = cart.headers()["x-cart-token"];
  const order = await (
    await request.post(`${API}/store/orders`, {
      headers: { ...app, "X-Cart-Token": token, "Idempotency-Key": crypto.randomUUID() },
      data: {
        phone_number: "55559876",
        recipient_name: "E2E Shopper",
        city: "Doha",
        zone_number: "66",
        shipping_method_code: "standard",
        payment_method: "card",
        accept_terms: true,
      },
    })
  ).json();
  const session = await (
    await request.post(`${API}/store/orders/${order.order_number}/payments`, {
      headers: { ...app, "X-Order-Token": order.order_token },
      data: { payment_method: "card", return_url: "http://localhost:3000/en" },
    })
  ).json();
  const ref = new URL(session.redirect_url).searchParams.get("ref") ?? "";
  await request.post(`${API}/webhooks/payments/fake/simulate`, {
    form: { ref, return: "http://localhost:3000/en", outcome: "captured" },
    maxRedirects: 0,
  });
  return order.order_number;
}

/** Card order placed, paid and delivered, then a return asked for by the customer: returns its number. */
export async function returnRequested(request: APIRequestContext): Promise<{ order: string; ret: string }> {
  const order = await paidOrder(request);
  const url = `${API}/admin/orders/${order}`;
  const detail = await (await request.get(url, { headers: ADMIN })).json();
  const line = detail.items[0];
  const pick = { order_item_id: line.id, lot_id: line.pickable_lots[0].id, quantity: line.quantity };
  await request.post(`${url}/pack`, { headers: ADMIN, data: { picks: [pick] } });
  await request.post(`${url}/ship`, { headers: ADMIN, data: { tracking_number: `AWB-${order}` } });
  await request.post(`${url}/deliver`, { headers: ADMIN });
  const lookup = await (
    await request.post(`${API}/store/order-lookup`, { data: { order_number: order, phone_number: "55559876" } })
  ).json();
  const ret = await request.post(`${API}/store/orders/${order}/returns`, {
    headers: { "X-Client": "primzee-app/1.0.0 (ios)", "X-Order-Token": lookup.order_token },
    data: { items: [{ sku_code: line.sku_code, quantity: 1 }], reason: "Shade too light", unopened: true },
  });
  return { order, ret: (await ret.json()).return_number };
}
