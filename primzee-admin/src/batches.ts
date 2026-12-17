import type { Schemas } from "./api";

type Order = Pick<Schemas["StaffOrder"], "order_number" | "placed_at" | "items">;
export type PackLine = {
  item: Schemas["StaffOrder"]["items"][number];
  picks: { lot_id: number; quantity: number }[];
  covered: boolean;
};

/**
 * Which batch each box comes from, for several orders at once: oldest order first, first-expiring batch first.
 * A batch's boxes go to one order at a time, so when it runs out the next order takes the next batch. (Planning
 * each order on its own gave every order the same batch, and the API refused all but the first few.) An order
 * that can't be fully covered takes nothing, leaving its boxes for the orders after it. With `warehouseId`, only
 * that warehouse's batches (an order is packed in one place).
 */
export function planBatches(orders: Order[], warehouseId?: number) {
  const plans = new Map<string, { lines: PackLine[]; ready: boolean }>();
  let left = new Map<number, number>(); // batch id -> boxes not yet given to an order here
  for (const o of [...orders].sort((a, b) => a.placed_at.localeCompare(b.placed_at))) {
    const mine = new Map(left);
    const lines = o.items.map((item): PackLine => {
      const picks: PackLine["picks"] = [];
      let need = item.quantity;
      for (const lot of item.pickable_lots) {
        if (warehouseId !== undefined && lot.warehouse_id !== warehouseId) continue;
        if (need <= 0) break;
        const take = Math.min(need, mine.get(lot.id) ?? lot.quantity_on_hand);
        if (take <= 0) continue;
        picks.push({ lot_id: lot.id, quantity: take });
        mine.set(lot.id, (mine.get(lot.id) ?? lot.quantity_on_hand) - take);
        need -= take;
      }
      return { item, picks, covered: need <= 0 };
    });
    const ready = lines.every((l) => l.covered);
    if (ready) left = mine;
    plans.set(o.order_number, { lines, ready });
  }
  return plans;
}
