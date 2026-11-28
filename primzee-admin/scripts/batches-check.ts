// node scripts/batches-check.ts — the bulk packing plan shares batches between orders (exit 1 if not).
import assert from "node:assert/strict";

import { planBatches } from "../src/batches.ts";

const lot = (id: number, quantity_on_hand: number, warehouse_id = 1) => ({
  id,
  lot_number: `L${id}`,
  expiry_date: "",
  quantity_on_hand,
  warehouse_id,
});
const order = (n: number, quantity: number, lots = [lot(1, 4), lot(2, 3)]) =>
  ({
    order_number: `O${n}`,
    placed_at: `2026-11-21T10:0${n}`,
    items: [{ id: n, quantity, pickable_lots: lots }],
  }) as never;

const plans = planBatches([order(3, 2), order(1, 3), order(2, 1), order(4, 5)]);
assert.deepEqual(plans.get("O1")!.lines[0].picks, [{ lot_id: 1, quantity: 3 }]); // oldest first
assert.deepEqual(plans.get("O2")!.lines[0].picks, [{ lot_id: 1, quantity: 1 }]); // batch 1 now empty
assert.deepEqual(plans.get("O3")!.lines[0].picks, [{ lot_id: 2, quantity: 2 }]); // so the next batch
assert.equal(plans.get("O4")!.ready, false); // only 1 box left anywhere: not packed, takes nothing

const split = [lot(5, 2, 1), lot(6, 2, 2)]; // two boxes in each of two warehouses
assert.equal(planBatches([order(5, 3, split)], 1).get("O5")!.ready, false); // one parcel: not from both
assert.deepEqual(planBatches([order(5, 2, split)], 2).get("O5")!.lines[0].picks, [{ lot_id: 6, quantity: 2 }]);
console.log("batches-check: ok");
