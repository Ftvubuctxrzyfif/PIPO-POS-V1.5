/**
 * Pure FIFO stock-batch cost allocation engine.
 * Decoupled from SQLite so it can be unit-tested directly with node:test / tsx.
 */

export interface StockBatchRow {
  id: number;
  unit_cost: number;
  remaining_qty: number;
}

export interface FifoConsumptionSlice {
  batch_id: number;
  qty: number;
  unit_cost: number;
  line_cost: number;
}

export interface FifoResult {
  slices: FifoConsumptionSlice[];
  total_consumed_qty: number;
  shortfall_qty: number;
  total_cost: number;
  unit_cost: number;
}

function r2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Consume `quantity` from `batches` ordered oldest-first (FIFO).
 * If batches run short (e.g., allow_negative_stock = true), uses `fallbackUnitCost` for shortfall.
 */
export function computeFifoConsumption(
  batches: StockBatchRow[],
  quantity: number,
  fallbackUnitCost = 0
): FifoResult {
  const targetQty = Math.max(0, r2(quantity));
  let remaining = targetQty;
  let totalCost = 0;
  let totalConsumed = 0;
  const slices: FifoConsumptionSlice[] = [];

  for (const batch of batches) {
    if (remaining <= 0) break;
    const avail = Math.max(0, r2(batch.remaining_qty));
    if (avail <= 0) continue;
    const take = r2(Math.min(avail, remaining));
    const unitCost = Math.max(0, r2(batch.unit_cost));
    const lineCost = r2(take * unitCost);
    slices.push({
      batch_id: batch.id,
      qty: take,
      unit_cost: unitCost,
      line_cost: lineCost,
    });
    totalCost = r2(totalCost + lineCost);
    totalConsumed = r2(totalConsumed + take);
    remaining = r2(remaining - take);
  }

  const shortfallQty = Math.max(0, remaining);
  if (shortfallQty > 0) {
    totalCost = r2(totalCost + shortfallQty * Math.max(0, r2(fallbackUnitCost)));
  }

  const effectiveUnitCost = targetQty > 0 ? r2(totalCost / targetQty) : r2(fallbackUnitCost);

  return {
    slices,
    total_consumed_qty: totalConsumed,
    shortfall_qty: shortfallQty,
    total_cost: totalCost,
    unit_cost: effectiveUnitCost,
  };
}
