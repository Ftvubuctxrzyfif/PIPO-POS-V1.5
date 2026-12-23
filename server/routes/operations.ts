import { Router } from 'express';
import { type AuthedRequest, logActivity, requireAuth, requirePerm } from '../auth.ts';
import { getAllSettings, getDb, withTransaction } from '../db.ts';
import { computeFifoConsumption } from '../fifo.ts';
import {
  addDays,
  addMonths,
  generateBarcode,
  generateSku,
  nextDocNo,
  recomputeCustomerDebt,
  recomputeSupplierDebt,
  recordCashMovement,
  round2,
  saveBase64Image,
} from '../helpers.ts';

export const operationsRouter = Router();

// ==================== CUSTOMERS ====================
operationsRouter.get('/customers', requireAuth, requirePerm('customers.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const where = q ? 'WHERE c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?' : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.customer_id = c.id AND s.status != 'cancelled') AS total_sales,
        (SELECT COALESCE(SUM(s.remaining_balance), 0) FROM sales s WHERE s.customer_id = c.id AND s.status != 'cancelled') +
        (SELECT COALESCE(SUM(r.remaining_balance), 0) FROM repairs r WHERE r.customer_id = c.id AND r.status NOT IN ('cancelled','failed')) AS debt_balance,
        (SELECT COUNT(*) FROM repairs r WHERE r.customer_id = c.id) AS repair_count
       FROM customers c
       ${where}
       ORDER BY c.updated_at DESC, c.id DESC
       LIMIT 500`
    )
    .all(...params);
  res.json(rows);
});

operationsRouter.get('/customers/:id/profile', requireAuth, requirePerm('customers.view'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  res.json({
    customer,
    debtBalance: recomputeCustomerDebt(id),
    sales: db.prepare('SELECT * FROM sales WHERE customer_id = ? ORDER BY id DESC').all(id),
    repairs: db.prepare('SELECT * FROM repairs WHERE customer_id = ? ORDER BY id DESC').all(id),
    warranties: db.prepare('SELECT * FROM warranties WHERE customer_id = ? ORDER BY id DESC').all(id),
    returns: db.prepare('SELECT * FROM returns WHERE customer_id = ? ORDER BY id DESC').all(id),
    payments: db
      .prepare("SELECT * FROM payments WHERE party_type = 'customer' AND party_id = ? ORDER BY id DESC")
      .all(id),
  });
});

operationsRouter.post('/customers', requireAuth, requirePerm('customers.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Customer name is required.' });
    return;
  }
  const now = new Date().toISOString();
  const db = getDb();
  const info = db
    .prepare(
      'INSERT INTO customers (name, phone, address, email, notes, store_credit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
    )
    .run(
      name,
      String(b.phone || '').trim(),
      String(b.address || '').trim(),
      String(b.email || '').trim(),
      String(b.notes || '').trim(),
      now,
      now
    );
  logActivity(req.user, 'customers.create', 'customer', Number(info.lastInsertRowid), name);
  res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(info.lastInsertRowid)));
});

operationsRouter.put('/customers/:id', requireAuth, requirePerm('customers.manage'), (req: AuthedRequest, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    'UPDATE customers SET name = ?, phone = ?, address = ?, email = ?, notes = ?, updated_at = ? WHERE id = ?'
  ).run(
    String(b.name ?? existing.name).trim(),
    String(b.phone ?? existing.phone).trim(),
    String(b.address ?? existing.address).trim(),
    String(b.email ?? existing.email).trim(),
    String(b.notes ?? existing.notes).trim(),
    new Date().toISOString(),
    id
  );
  res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
});

operationsRouter.delete('/customers/:id', requireAuth, requirePerm('customers.manage'), (req, res) => {
  getDb().prepare('DELETE FROM customers WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ==================== SUPPLIERS ====================
operationsRouter.get('/suppliers', requireAuth, requirePerm('suppliers.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const where = q ? 'WHERE s.name LIKE ? OR s.company LIKE ? OR s.phone LIKE ?' : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  const rows = db
    .prepare(
      `SELECT s.*,
        (SELECT COALESCE(SUM(p.total), 0) FROM purchases p WHERE p.supplier_id = s.id AND p.status != 'cancelled') AS total_purchases,
        (SELECT COALESCE(SUM(p.remaining_balance), 0) FROM purchases p WHERE p.supplier_id = s.id AND p.status != 'cancelled') AS debt_balance
       FROM suppliers s
       ${where}
       ORDER BY s.updated_at DESC, s.id DESC
       LIMIT 500`
    )
    .all(...params);
  res.json(rows);
});

operationsRouter.get('/suppliers/:id/profile', requireAuth, requirePerm('suppliers.view'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!supplier) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  res.json({
    supplier,
    debtBalance: recomputeSupplierDebt(id),
    purchases: db.prepare('SELECT * FROM purchases WHERE supplier_id = ? ORDER BY id DESC').all(id),
    payments: db
      .prepare("SELECT * FROM payments WHERE party_type = 'supplier' AND party_id = ? ORDER BY id DESC")
      .all(id),
  });
});

operationsRouter.post('/suppliers', requireAuth, requirePerm('suppliers.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  const now = new Date().toISOString();
  const db = getDb();
  const info = db
    .prepare(
      'INSERT INTO suppliers (name, company, phone, address, email, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      name,
      String(b.company || '').trim(),
      String(b.phone || '').trim(),
      String(b.address || '').trim(),
      String(b.email || '').trim(),
      String(b.notes || '').trim(),
      now,
      now
    );
  logActivity(req.user, 'suppliers.create', 'supplier', Number(info.lastInsertRowid), name);
  res.status(201).json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(info.lastInsertRowid)));
});

operationsRouter.put('/suppliers/:id', requireAuth, requirePerm('suppliers.manage'), (req: AuthedRequest, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    'UPDATE suppliers SET name = ?, company = ?, phone = ?, address = ?, email = ?, notes = ?, updated_at = ? WHERE id = ?'
  ).run(
    String(b.name ?? existing.name).trim(),
    String(b.company ?? existing.company).trim(),
    String(b.phone ?? existing.phone).trim(),
    String(b.address ?? existing.address).trim(),
    String(b.email ?? existing.email).trim(),
    String(b.notes ?? existing.notes).trim(),
    new Date().toISOString(),
    id
  );
  res.json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id));
});

operationsRouter.delete('/suppliers/:id', requireAuth, requirePerm('suppliers.manage'), (req, res) => {
  getDb().prepare('DELETE FROM suppliers WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ==================== POS & SALES ====================
operationsRouter.get('/sales', requireAuth, requirePerm('sales.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (q) {
    where.push('(invoice_no LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (status) {
    where.push('payment_status = ?');
    params.push(status);
  }
  const rows = db
    .prepare(
      `SELECT * FROM sales ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 300`
    )
    .all(...params);
  res.json(rows);
});

operationsRouter.get('/sales/:id', requireAuth, requirePerm('sales.view'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(id);
  if (!sale) {
    res.status(404).json({ error: 'Sale not found.' });
    return;
  }
  const items = db
    .prepare(
      `SELECT si.*, p.product_type, p.brand, p.model, p.ram, p.storage, p.color, c.name AS category_name
       FROM sale_items si
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE si.sale_id = ?`
    )
    .all(id);
  const payments = db
    .prepare("SELECT * FROM payments WHERE reference_type = 'sale' AND reference_id = ? ORDER BY id ASC")
    .all(id);
  res.json({ sale, items, payments });
});

operationsRouter.post('/sales', requireAuth, requirePerm('pos.use'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'At least one item is required for a sale.' });
    return;
  }

  const settings = getAllSettings();
  const allowNegative = Boolean(settings.allow_negative_stock);
  const configuredTaxRate = settings.tax_enabled ? Number(settings.tax_rate) || 0 : 0;
  const taxRate = b.tax_rate !== undefined ? Math.max(0, Number(b.tax_rate) || 0) : configuredTaxRate;
  const saleDiscount = Math.max(0, round2(b.sale_discount || 0));
  const rawPayments = Array.isArray(b.payments) ? b.payments : [];

  try {
    const result = withTransaction((tx) => {
      const now = new Date().toISOString();
      const invoiceNo = nextDocNo('sale', String(settings.invoice_prefix || 'INV'));

      let customerId: number | null = b.customer_id ? Number(b.customer_id) : null;
      let customerName = 'Walk-in Customer';
      let customerPhone = '';
      if (customerId) {
        const cust = tx.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as
          | { id: number; name: string; phone: string; store_credit: number }
          | undefined;
        if (!cust) throw new Error('Selected customer not found.');
        customerName = cust.name;
        customerPhone = cust.phone;
      }

      let subtotal = 0;
      let itemDiscountTotal = 0;
      const preparedItems: Array<{
        product_id: number;
        device_id: number | null;
        imei: string;
        sku: string;
        barcode: string;
        product_name: string;
        quantity: number;
        unit_price: number;
        cost_price: number;
        discount: number;
        line_total: number;
        warranty_months: number;
        prev_qty: number;
        new_qty: number;
      }> = [];

      for (const raw of items) {
        const qty = round2(Number(raw.quantity) || 0);
        if (qty <= 0) throw new Error('Item quantity must be greater than zero.');
        const product = tx
          .prepare('SELECT * FROM products WHERE id = ?')
          .get(Number(raw.product_id)) as
          | {
              id: number;
              sku: string;
              barcode: string;
              name: string;
              quantity: number;
              purchase_price: number;
              selling_price: number;
              warranty_months: number;
            }
          | undefined;
        if (!product) throw new Error('Product not found in inventory.');

        let deviceId: number | null = raw.device_id ? Number(raw.device_id) : null;
        let imei = String(raw.imei || '').trim();
        let unitCost = product.purchase_price;
        let warrantyMonths = Number(raw.warranty_months ?? product.warranty_months) || 0;

        if (deviceId) {
          const device = tx
            .prepare("SELECT * FROM phone_devices WHERE id = ? AND product_id = ?")
            .get(deviceId, product.id) as
            | { id: number; imei: string; status: string; purchase_price: number; warranty_months: number }
            | undefined;
          if (!device || device.status !== 'in_stock') {
            throw new Error(`Device IMEI is not available in stock.`);
          }
          if (qty !== 1) throw new Error('IMEI-tracked phone line must have quantity 1.');
          imei = device.imei;
          unitCost = device.purchase_price || product.purchase_price;
          warrantyMonths = device.warranty_months || warrantyMonths;
        }

        if (!allowNegative && product.quantity < qty) {
          throw new Error(`Insufficient stock for "${product.name}". Available: ${product.quantity}`);
        }

        const unitPrice = Math.max(0, round2(raw.unit_price ?? product.selling_price));
        const itemDiscount = Math.max(0, round2(raw.discount || 0));
        const lineGross = round2(unitPrice * qty);
        if (itemDiscount > lineGross) {
          throw new Error(`Discount exceeds line total for "${product.name}".`);
        }
        const lineTotal = round2(lineGross - itemDiscount);
        subtotal = round2(subtotal + lineGross);
        itemDiscountTotal = round2(itemDiscountTotal + itemDiscount);

        const newQty = round2(product.quantity - qty);
        preparedItems.push({
          product_id: product.id,
          device_id: deviceId,
          imei,
          sku: product.sku,
          barcode: product.barcode,
          product_name: product.name,
          quantity: qty,
          unit_price: unitPrice,
          cost_price: unitCost,
          discount: itemDiscount,
          line_total: lineTotal,
          warranty_months: warrantyMonths,
          prev_qty: product.quantity,
          new_qty: newQty,
        });
      }

      const taxableBase = Math.max(0, round2(subtotal - itemDiscountTotal - saleDiscount));
      const taxAmount = round2((taxableBase * taxRate) / 100);
      const total = round2(taxableBase + taxAmount);

      let paidAmount = 0;
      const validPayments = rawPayments
        .map((p: { amount?: number; method?: string; notes?: string }) => ({
          amount: Math.max(0, round2(p.amount || 0)),
          method: ['cash', 'card', 'transfer', 'store_credit', 'other'].includes(String(p.method))
            ? String(p.method)
            : 'cash',
          notes: String(p.notes || '').trim(),
        }))
        .filter((p: { amount: number }) => p.amount > 0);

      for (const p of validPayments) {
        paidAmount = round2(paidAmount + p.amount);
      }
      if (paidAmount > total && !b.allow_overpay) {
        // cap recorded payment to invoice total (change is given back on frontend)
        const excess = round2(paidAmount - total);
        if (validPayments.length > 0) {
          const last = validPayments[validPayments.length - 1];
          last.amount = Math.max(0, round2(last.amount - excess));
        }
        paidAmount = total;
      }

      const remainingBalance = Math.max(0, round2(total - paidAmount));
      if (remainingBalance > 0 && !customerId) {
        throw new Error('Select a customer for partial or credit sales.');
      }

      const paymentStatus =
        remainingBalance === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'credit';

      const saleInfo = tx
        .prepare(
          `INSERT INTO sales
           (invoice_no, customer_id, customer_name, customer_phone, subtotal, item_discount_total, sale_discount,
            tax_rate, tax_amount, total, paid_amount, remaining_balance, payment_status, status, notes, user_id, cashier_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
        )
        .run(
          invoiceNo,
          customerId,
          customerName,
          customerPhone,
          subtotal,
          itemDiscountTotal,
          saleDiscount,
          taxRate,
          taxAmount,
          total,
          paidAmount,
          remainingBalance,
          paymentStatus,
          String(b.notes || '').trim(),
          req.user?.id ?? null,
          req.user?.full_name || req.user?.username || '',
          now
        );
      const saleId = Number(saleInfo.lastInsertRowid);

      // Insert sale items, deduct stock EXACTLY ONCE using FIFO stock_batches, mark phone IMEIs sold, create warranties
      for (const item of preparedItems) {
        // Compute FIFO cost from oldest remaining stock_batches BEFORE inserting sale_item
        const availableBatches = tx
          .prepare(
            `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = 'product' AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
          )
          .all(item.product_id) as Array<{ id: number; remaining_qty: number; unit_cost: number }>;

        const fifo = computeFifoConsumption(
          availableBatches,
          item.quantity,
          item.cost_price
        );
        const effectiveCostPrice =
          item.device_id && item.cost_price > 0
            ? item.cost_price
            : availableBatches.length > 0
            ? fifo.unit_cost
            : item.cost_price;

        const siInfo = tx.prepare(
          `INSERT INTO sale_items
           (sale_id, product_id, device_id, imei, sku, barcode, product_name, quantity, unit_price, cost_price, discount, tax_amount, total, warranty_months, returned_qty)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0)`
        ).run(
          saleId,
          item.product_id,
          item.device_id,
          item.imei,
          item.sku,
          item.barcode,
          item.product_name,
          item.quantity,
          item.unit_price,
          effectiveCostPrice,
          item.discount,
          item.line_total,
          item.warranty_months
        );
        const saleItemId = Number(siInfo.lastInsertRowid);

        // Decrement consumed FIFO batches and log exact slices for accurate cancel/return restoration
        for (const slice of fifo.slices) {
          tx.prepare('UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?').run(
            slice.qty,
            slice.batch_id
          );
          tx.prepare(
            `INSERT INTO sale_item_batch_consumptions (sale_item_id, batch_id, qty, unit_cost)
             VALUES (?, ?, ?, ?)`
          ).run(saleItemId, slice.batch_id, slice.qty, slice.unit_cost);
        }

        // Read fresh quantity inside transaction to avoid double-deduction across duplicate product lines
        const currentP = tx
          .prepare('SELECT quantity FROM products WHERE id = ?')
          .get(item.product_id) as { quantity: number };
        const freshNewQty = round2(currentP.quantity - item.quantity);
        if (!allowNegative && freshNewQty < 0) {
          throw new Error(`Insufficient stock for "${item.product_name}".`);
        }

        tx.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(
          freshNewQty,
          now,
          item.product_id
        );
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('product', ?, ?, 'sale', ?, ?, ?, ?, 'sale', ?, ?, ?, ?)`
        ).run(
          item.product_id,
          item.product_name,
          -item.quantity,
          currentP.quantity,
          freshNewQty,
          `POS Sale ${invoiceNo}`,
          saleId,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );

        if (item.device_id) {
          tx.prepare(
            "UPDATE phone_devices SET status = 'sold', sale_id = ?, customer_id = ?, sale_date = ? WHERE id = ?"
          ).run(saleId, customerId, now.slice(0, 10), item.device_id);
        }

        if (item.warranty_months > 0) {
          const endDate = addMonths(now, item.warranty_months);
          const durationDays = Math.round(
            (new Date(endDate).getTime() - new Date(now).getTime()) / (1000 * 60 * 60 * 24)
          );
          tx.prepare(
            `INSERT INTO warranties
             (warranty_no, type, source_type, source_id, source_no, customer_id, customer_name, customer_phone,
              item_name, imei, start_date, end_date, duration_days, status, notes, created_at)
             VALUES (?, 'product', 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '', ?)`
          ).run(
            nextDocNo('warranty', 'WRN'),
            saleId,
            invoiceNo,
            customerId,
            customerName,
            customerPhone,
            item.product_name,
            item.imei,
            now.slice(0, 10),
            endDate.slice(0, 10),
            durationDays,
            now
          );
        }
      }

      // Record payments & cash drawer entries
      const splitGroup = validPayments.length > 1 ? `SPL-${invoiceNo}` : '';
      for (const p of validPayments) {
        if (p.amount <= 0) continue;
        if (p.method === 'store_credit') {
          if (!customerId) throw new Error('Customer required for store credit payment.');
          const c = tx.prepare('SELECT store_credit FROM customers WHERE id = ?').get(customerId) as {
            store_credit: number;
          };
          if (c.store_credit < p.amount) {
            throw new Error(`Insufficient store credit. Available: ${c.store_credit}`);
          }
          tx.prepare('UPDATE customers SET store_credit = ROUND(store_credit - ?, 2) WHERE id = ?').run(
            p.amount,
            customerId
          );
        }
        const payNo = nextDocNo('payment', 'PAY');
        tx.prepare(
          `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, split_group, notes, user_id, user_name, created_at)
           VALUES (?, 'customer', ?, ?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          payNo,
          customerId,
          customerName,
          saleId,
          invoiceNo,
          p.amount,
          p.method,
          splitGroup,
          p.notes,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );

        if (p.method === 'cash') {
          recordCashMovement({
            type: 'sale',
            amount: p.amount,
            direction: 'in',
            description: `Cash Sale ${invoiceNo} (${customerName})`,
            referenceType: 'sale',
            referenceId: saleId,
            userId: req.user?.id,
            userName: req.user?.full_name || '',
          });
        }
      }

      return {
        sale: tx.prepare('SELECT * FROM sales WHERE id = ?').get(saleId),
        items: tx.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId),
        payments: tx
          .prepare("SELECT * FROM payments WHERE reference_type = 'sale' AND reference_id = ?")
          .all(saleId),
      };
    });

    logActivity(req.user, 'sales.create', 'sale', (result.sale as { invoice_no: string }).invoice_no);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed' });
  }
});

operationsRouter.post('/sales/:id/cancel', requireAuth, requirePerm('sales.cancel'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || 'Cancelled by authorized user').trim();
  try {
    withTransaction((tx) => {
      const sale = tx.prepare('SELECT * FROM sales WHERE id = ?').get(id) as
        | { id: number; invoice_no: string; status: string; paid_amount: number; customer_id: number | null; customer_name: string }
        | undefined;
      if (!sale) throw new Error('Sale not found.');
      if (sale.status === 'cancelled') throw new Error('Sale is already cancelled.');

      const now = new Date().toISOString();
      const items = tx.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(id) as Array<{
        id: number;
        product_id: number;
        device_id: number | null;
        product_name: string;
        quantity: number;
        returned_qty: number;
        cost_price: number;
      }>;

      for (const item of items) {
        const remainingToRestore = round2(item.quantity - item.returned_qty);
        if (remainingToRestore > 0) {
          const p = tx.prepare('SELECT quantity FROM products WHERE id = ?').get(item.product_id) as {
            quantity: number;
          };
          const newQty = round2(p.quantity + remainingToRestore);
          tx.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(
            newQty,
            now,
            item.product_id
          );

          // Restore exact FIFO stock batches consumed by this sale item
          const consumptions = tx
            .prepare(
              `SELECT id, batch_id, qty, unit_cost FROM sale_item_batch_consumptions
               WHERE sale_item_id = ? ORDER BY id DESC`
            )
            .all(item.id) as Array<{ id: number; batch_id: number; qty: number; unit_cost: number }>;
          let leftToRestore = remainingToRestore;
          for (const c of consumptions) {
            if (leftToRestore <= 0) break;
            const take = Math.min(leftToRestore, c.qty);
            tx.prepare('UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty + ?, 2) WHERE id = ?').run(
              take,
              c.batch_id
            );
            leftToRestore = round2(leftToRestore - take);
          }
          if (leftToRestore > 0) {
            tx.prepare(
              `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
               VALUES ('product', ?, 'return', ?, ?, ?, ?, ?)`
            ).run(item.product_id, id, leftToRestore, leftToRestore, item.cost_price, now);
          }

          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'sale_cancel', ?, ?, ?, ?, 'sale', ?, ?, ?, ?)`
          ).run(
            item.product_id,
            item.product_name,
            remainingToRestore,
            p.quantity,
            newQty,
            `Cancelled ${sale.invoice_no}: ${reason}`,
            id,
            req.user?.id ?? null,
            req.user?.full_name || '',
            now
          );
        }
        if (item.device_id) {
          tx.prepare(
            "UPDATE phone_devices SET status = 'in_stock', sale_id = NULL, customer_id = NULL, sale_date = '' WHERE id = ?"
          ).run(item.device_id);
        }
      }

      // Refund cash paid (minus any cash already refunded via returns on this sale)
      const cashPaid = tx
        .prepare(
          "SELECT COALESCE(SUM(amount), 0) AS amt FROM payments WHERE reference_type = 'sale' AND reference_id = ? AND method = 'cash'"
        )
        .get(id) as { amt: number };
      const alreadyRefundedCash = tx
        .prepare(
          "SELECT COALESCE(SUM(total_refund), 0) AS amt FROM returns WHERE original_sale_id = ? AND refund_method = 'cash'"
        )
        .get(id) as { amt: number };
      const netCashRefund = Math.max(0, round2((cashPaid.amt || 0) - (alreadyRefundedCash.amt || 0)));
      if (netCashRefund > 0) {
        recordCashMovement({
          type: 'refund',
          amount: netCashRefund,
          direction: 'out',
          description: `Sale Cancellation Refund ${sale.invoice_no}`,
          referenceType: 'sale',
          referenceId: id,
          userId: req.user?.id,
          userName: req.user?.full_name || '',
        });
      }

      // Refund store credit used on this sale (minus any already refunded as store_credit via returns)
      if (sale.customer_id) {
        const creditPaid = tx
          .prepare(
            "SELECT COALESCE(SUM(amount), 0) AS amt FROM payments WHERE reference_type = 'sale' AND reference_id = ? AND method = 'store_credit'"
          )
          .get(id) as { amt: number };
        const alreadyRefundedCredit = tx
          .prepare(
            "SELECT COALESCE(SUM(total_refund), 0) AS amt FROM returns WHERE original_sale_id = ? AND refund_method = 'store_credit'"
          )
          .get(id) as { amt: number };
        const netCreditRefund = Math.max(0, round2((creditPaid.amt || 0) - (alreadyRefundedCredit.amt || 0)));
        if (netCreditRefund > 0) {
          tx.prepare('UPDATE customers SET store_credit = ROUND(store_credit + ?, 2) WHERE id = ?').run(
            netCreditRefund,
            sale.customer_id
          );
        }
      }

      tx.prepare(
        "UPDATE sales SET status = 'cancelled', payment_status = 'cancelled', remaining_balance = 0, notes = notes || ? WHERE id = ?"
      ).run(`\n[CANCELLED] ${reason}`, id);
      tx.prepare("UPDATE warranties SET status = 'void' WHERE source_type = 'sale' AND source_id = ?").run(id);
    });
    logActivity(req.user, 'sales.cancel', 'sale', id, reason);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cancellation failed' });
  }
});

// ==================== PURCHASES ====================
operationsRouter.get('/purchases', requireAuth, requirePerm('purchases.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const where = q ? 'WHERE invoice_no LIKE ? OR supplier_name LIKE ?' : '';
  const params = q ? [`%${q}%`, `%${q}%`] : [];
  const rows = db
    .prepare(`SELECT * FROM purchases ${where} ORDER BY id DESC LIMIT 300`)
    .all(...params);
  res.json(rows);
});

operationsRouter.get('/purchases/:id', requireAuth, requirePerm('purchases.view'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const purchase = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
  if (!purchase) {
    res.status(404).json({ error: 'Purchase not found.' });
    return;
  }
  const items = db
    .prepare(
      `SELECT pi.*,
              CASE WHEN pi.item_type = 'product' THEN p.product_type ELSE 'spare_part' END AS product_type,
              CASE WHEN pi.item_type = 'product' THEN p.brand ELSE sp.compatible_brand END AS brand,
              CASE WHEN pi.item_type = 'product' THEN p.model ELSE sp.compatible_model END AS model,
              CASE WHEN pi.item_type = 'product' THEN p.ram ELSE '' END AS ram,
              CASE WHEN pi.item_type = 'product' THEN p.storage ELSE '' END AS storage,
              CASE WHEN pi.item_type = 'product' THEN p.color ELSE '' END AS color,
              CASE WHEN pi.item_type = 'product' THEN COALESCE(p.quantity, 0) ELSE COALESCE(sp.available_qty, 0) END AS available_qty,
              COALESCE(cp.name, csp.name, '') AS category_name
       FROM purchase_items pi
       LEFT JOIN products p ON pi.item_type = 'product' AND p.id = pi.item_id
       LEFT JOIN categories cp ON cp.id = p.category_id
       LEFT JOIN spare_parts sp ON pi.item_type = 'spare_part' AND sp.id = pi.item_id
       LEFT JOIN categories csp ON csp.id = sp.category_id
       WHERE pi.purchase_id = ?`
    )
    .all(id);
  res.json({
    purchase,
    items,
    payments: db
      .prepare("SELECT * FROM payments WHERE reference_type = 'purchase' AND reference_id = ?")
      .all(id),
  });
});

operationsRouter.post('/purchases', requireAuth, requirePerm('purchases.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'At least one purchase item is required.' });
    return;
  }

  try {
    const result = withTransaction((tx) => {
      const settings = getAllSettings();
      const now = new Date().toISOString();
      const invoiceNo =
        String(b.invoice_no || '').trim() ||
        nextDocNo('purchase', String(settings.purchase_prefix || 'PUR'));

      const supplierId = b.supplier_id ? Number(b.supplier_id) : null;
      let supplierName = String(b.supplier_name || '').trim();
      if (supplierId) {
        const s = tx.prepare('SELECT name FROM suppliers WHERE id = ?').get(supplierId) as
          | { name: string }
          | undefined;
        if (s) supplierName = s.name;
      }

      let subtotal = 0;
      const prepared: Array<{
        item_type: 'product' | 'spare_part';
        item_id: number;
        sku: string;
        barcode: string;
        item_name: string;
        quantity: number;
        unit_cost: number;
        total: number;
        imei_list: string[];
      }> = [];

      const createdItems: Array<{ type: 'product' | 'accessory' | 'spare_part'; id: number; name: string }> = [];

      for (const raw of items) {
        const qty = round2(Number(raw.quantity) || 0);
        const unitCost = Math.max(0, round2(Number(raw.unit_cost) || 0));
        if (qty <= 0) throw new Error('Quantity must be positive.');

        let itemType: 'product' | 'spare_part' = raw.item_type === 'spare_part' ? 'spare_part' : 'product';
        let record: { id: number; sku: string; barcode: string; name: string } | undefined;

        if (raw.is_new && raw.new_item && typeof raw.new_item === 'object') {
          const ni = raw.new_item as Record<string, unknown>;
          const name = String(ni.name || '').trim();
          if (!name) throw new Error('New item name is required.');

          const requestedBarcode = String(ni.barcode || '').trim();
          const barcodeFormat = ['EAN13', 'EAN8', 'CODE128'].includes(String(ni.barcode_format || ''))
            ? String(ni.barcode_format)
            : String(settings.barcode_format || 'CODE128');

          let barcode = requestedBarcode;
          if (barcode) {
            const pHit = tx.prepare('SELECT 1 FROM products WHERE barcode = ? COLLATE NOCASE').get(barcode);
            const spHit = tx.prepare('SELECT 1 FROM spare_parts WHERE barcode = ? COLLATE NOCASE').get(barcode);
            if (pHit || spHit) {
              const dupErr = new Error(`Barcode "${barcode}" is already assigned to another item.`) as Error & {
                status?: number;
              };
              dupErr.status = 409;
              throw dupErr;
            }
          } else {
            barcode = generateBarcode(barcodeFormat);
          }

          const sellingPrice = Math.max(0, round2(Number(ni.selling_price) || 0));
          const categoryId = ni.category_id ? Number(ni.category_id) : null;
          const catRow = categoryId
            ? (tx.prepare('SELECT id, name, type FROM categories WHERE id = ?').get(categoryId) as
                | { id: number; name: string; type: string }
                | undefined)
            : undefined;
          if (categoryId && !catRow) {
            throw new Error('Selected category was not found.');
          }
          if (catRow && catRow.type === 'expense') {
            throw new Error('Expense categories cannot be assigned to inventory items.');
          }

          // Automatically determine section from the selected category (falling back to provided section)
          const section =
            catRow?.type === 'spare_part'
              ? 'spare_part'
              : catRow?.type === 'accessory'
                ? 'accessory'
                : catRow?.type === 'product'
                  ? 'product'
                  : ni.section === 'spare_part'
                    ? 'spare_part'
                    : ni.section === 'accessory'
                      ? 'accessory'
                      : 'product';

          if (section === 'spare_part') {
            itemType = 'spare_part';
            const sku = generateSku('PRT');
            const compatBrand = String(ni.compatible_brand || ni.brand || '').trim();
            const compatModel = String(ni.compatible_model || ni.model || '').trim();
            const quality = ['original', 'oem', 'compatible', 'refurbished', 'used'].includes(String(ni.quality || ''))
              ? String(ni.quality)
              : 'original';
            const info = tx
              .prepare(
                `INSERT INTO spare_parts
                 (sku, barcode, barcode_format, name, category_id, compatible_brand, compatible_model, quality,
                  color, purchase_price, selling_price, available_qty, reserved_qty, damaged_qty, min_stock,
                  supplier_id, shelf_location, notes, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 0, 0, 0, 0, ?, '', '', ?, ?)`
              )
              .run(
                sku,
                barcode,
                barcodeFormat,
                name,
                categoryId,
                compatBrand,
                compatModel,
                quality,
                unitCost,
                sellingPrice,
                supplierId,
                now,
                now
              );
            const newId = Number(info.lastInsertRowid);
            record = { id: newId, sku, barcode, name };
            createdItems.push({ type: 'spare_part', id: newId, name });
          } else {
            itemType = 'product';
            const isAccessory = section === 'accessory';
            const isPhoneCat =
              !isAccessory &&
              Boolean(
                catRow?.name &&
                  /\b(smartphone|smartphones|feature phone|feature phones|mobile phone|mobile phones|iphone|iphones)\b|^phones?$/i.test(
                    catRow.name.trim()
                  )
              );
            const productType = isAccessory
              ? 'accessory'
              : catRow
                ? isPhoneCat
                  ? 'phone'
                  : 'general'
                : ['phone', 'general', 'battery', 'screen', 'charger', 'cable'].includes(String(ni.product_type || ''))
                  ? String(ni.product_type)
                  : 'general';
            const isPhone = productType === 'phone';
            const sku = generateSku(isAccessory ? 'ACC' : isPhone ? 'PHN' : 'PRD');
            const brand = isPhone ? String(ni.brand || '').trim() : '';
            const model = isPhone ? String(ni.model || '').trim() : '';
            if (isPhone && !brand) {
              throw new Error(`Phone brand is required for "${name}".`);
            }
            const ram = isPhone ? String(ni.ram || '').trim() : '';
            const storage = isPhone ? String(ni.storage || '').trim() : '';
            const color = isPhone ? String(ni.color || '').trim() : '';
            const warrantyMonths = isAccessory ? 0 : Math.max(0, Number(ni.warranty_months) || 0);

            const info = tx
              .prepare(
                `INSERT INTO products
                 (sku, barcode, barcode_format, name, category_id, brand, model, ram, storage, color, description, product_type,
                  purchase_price, selling_price, quantity, min_stock, max_stock, supplier_id, image_url,
                  status, shelf_location, warranty_months, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 0, 0, 0, ?, '', 'active', '', ?, ?, ?)`
              )
              .run(
                sku,
                barcode,
                barcodeFormat,
                name,
                categoryId,
                brand,
                model,
                ram,
                storage,
                color,
                productType,
                unitCost,
                sellingPrice,
                isAccessory ? null : supplierId,
                warrantyMonths,
                now,
                now
              );
            const newId = Number(info.lastInsertRowid);
            record = { id: newId, sku, barcode, name };
            createdItems.push({ type: isAccessory ? 'accessory' : 'product', id: newId, name });
          }
        } else {
          const table = itemType === 'spare_part' ? 'spare_parts' : 'products';
          record = tx
            .prepare(`SELECT id, sku, barcode, name FROM ${table} WHERE id = ?`)
            .get(Number(raw.item_id)) as
            | { id: number; sku: string; barcode: string; name: string }
            | undefined;
          if (!record) throw new Error(`Referenced ${itemType} not found.`);
        }

        const lineTotal = round2(qty * unitCost);
        subtotal = round2(subtotal + lineTotal);
        const imeis = Array.isArray(raw.imei_list)
          ? raw.imei_list.map((s: string) => String(s).trim()).filter(Boolean)
          : [];
        if (imeis.length > 0) {
          if (itemType !== 'product') {
            throw new Error(`IMEIs cannot be assigned to spare part "${record.name}".`);
          }
          const flatImeis: string[] = [];
          for (const entry of imeis) {
            const parts = entry.split(/[|/]+/).map((s: string) => s.trim()).filter(Boolean);
            if (parts[0]) flatImeis.push(parts[0].toLowerCase());
            if (parts[1]) flatImeis.push(parts[1].toLowerCase());
          }
          if (new Set(flatImeis).size !== flatImeis.length) {
            throw new Error(`Duplicate IMEI detected in purchase line for "${record.name}".`);
          }
          if (imeis.length !== qty) {
            throw new Error(`IMEI count (${imeis.length}) must match quantity (${qty}) for "${record.name}".`);
          }
        }
        prepared.push({
          item_type: itemType,
          item_id: record.id,
          sku: record.sku,
          barcode: record.barcode,
          item_name: record.name,
          quantity: qty,
          unit_cost: unitCost,
          total: lineTotal,
          imei_list: imeis,
        });
      }

      const discount = Math.max(0, round2(b.discount || 0));
      const taxRate = Math.max(0, Number(b.tax_rate) || 0);
      const taxable = Math.max(0, round2(subtotal - discount));
      const taxAmount = round2((taxable * taxRate) / 100);
      const total = round2(taxable + taxAmount);
      const paidAmount = Math.min(total, Math.max(0, round2(b.paid_amount ?? total)));
      const remaining = Math.max(0, round2(total - paidAmount));
      const paymentStatus = remaining === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'credit';
      const paymentMethod = ['cash', 'card', 'transfer', 'other'].includes(b.payment_method)
        ? b.payment_method
        : 'cash';

      const info = tx
        .prepare(
          `INSERT INTO purchases
           (invoice_no, supplier_id, supplier_name, subtotal, discount, tax_rate, tax_amount, total,
            paid_amount, remaining_balance, payment_status, status, payment_method, notes, user_id, user_name, purchase_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, ?)`
        )
        .run(
          invoiceNo,
          supplierId,
          supplierName || 'Direct Purchase',
          subtotal,
          discount,
          taxRate,
          taxAmount,
          total,
          paidAmount,
          remaining,
          paymentStatus,
          paymentMethod,
          String(b.notes || '').trim(),
          req.user?.id ?? null,
          req.user?.full_name || '',
          String(b.purchase_date || now.slice(0, 10)),
          now
        );
      const purchaseId = Number(info.lastInsertRowid);

      for (const item of prepared) {
        tx.prepare(
          `INSERT INTO purchase_items
           (purchase_id, item_type, item_id, sku, barcode, item_name, quantity, unit_cost, total, imei_list_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          purchaseId,
          item.item_type,
          item.item_id,
          item.sku,
          item.barcode,
          item.item_name,
          item.quantity,
          item.unit_cost,
          item.total,
          JSON.stringify(item.imei_list)
        );

        if (item.item_type === 'product') {
          const p = tx.prepare('SELECT quantity, warranty_months, selling_price, color, storage, ram FROM products WHERE id = ?').get(
            item.item_id
          ) as { quantity: number; warranty_months: number; selling_price: number; color: string; storage: string; ram: string };
          const newQty = round2(p.quantity + item.quantity);
          // CRITICAL: Do NOT overwrite products.purchase_price! Old stock keeps its original FIFO cost in stock_batches.
          tx.prepare(
            'UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?'
          ).run(newQty, now, item.item_id);
          tx.prepare(
            `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
             VALUES ('product', ?, 'purchase', ?, ?, ?, ?, ?)`
          ).run(item.item_id, purchaseId, item.quantity, item.quantity, item.unit_cost, now);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'purchase', ?, ?, ?, ?, 'purchase', ?, ?, ?, ?)`
          ).run(
            item.item_id,
            item.item_name,
            item.quantity,
            p.quantity,
            newQty,
            `Purchase ${invoiceNo}`,
            purchaseId,
            req.user?.id ?? null,
            req.user?.full_name || '',
            now
          );

          for (const rawImei of item.imei_list) {
            const parts = rawImei.split(/[|/]+/).map((s) => s.trim()).filter(Boolean);
            const imei1 = parts[0] || '';
            const imei2 = parts[1] || '';
            if (!imei1) continue;
            const dup = tx
              .prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)")
              .get(imei1, imei1);
            if (dup) throw new Error(`Duplicate IMEI in purchase: ${imei1}`);
            if (imei2) {
              const dup2 = tx
                .prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)")
                .get(imei2, imei2);
              if (dup2) throw new Error(`Duplicate IMEI2 in purchase: ${imei2}`);
            }
            tx.prepare(
              `INSERT INTO phone_devices
               (product_id, imei, imei2, color, storage, ram, purchase_price, selling_price, supplier_id, purchase_id, warranty_months, purchase_date, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_stock', ?)`
            ).run(
              item.item_id,
              imei1,
              imei2,
              p.color || '',
              p.storage || '',
              p.ram || '',
              item.unit_cost,
              p.selling_price,
              supplierId,
              purchaseId,
              p.warranty_months,
              String(b.purchase_date || now.slice(0, 10)),
              now
            );
          }
        } else {
          const sp = tx
            .prepare('SELECT available_qty FROM spare_parts WHERE id = ?')
            .get(item.item_id) as { available_qty: number };
          const newQty = round2(sp.available_qty + item.quantity);
          // CRITICAL: Do NOT overwrite spare_parts.purchase_price! Old stock keeps its original FIFO cost in stock_batches.
          tx.prepare(
            'UPDATE spare_parts SET available_qty = ?, updated_at = ? WHERE id = ?'
          ).run(newQty, now, item.item_id);
          tx.prepare(
            `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
             VALUES ('spare_part', ?, 'purchase', ?, ?, ?, ?, ?)`
          ).run(item.item_id, purchaseId, item.quantity, item.quantity, item.unit_cost, now);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('spare_part', ?, ?, 'purchase', ?, ?, ?, ?, 'purchase', ?, ?, ?, ?)`
          ).run(
            item.item_id,
            item.item_name,
            item.quantity,
            sp.available_qty,
            newQty,
            `Purchase ${invoiceNo}`,
            purchaseId,
            req.user?.id ?? null,
            req.user?.full_name || '',
            now
          );
        }
      }

      if (paidAmount > 0) {
        tx.prepare(
          `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, notes, user_id, user_name, created_at)
           VALUES (?, 'supplier', ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          nextDocNo('payment', 'PAY'),
          supplierId,
          supplierName || 'Direct Supplier',
          purchaseId,
          invoiceNo,
          paidAmount,
          paymentMethod,
          `Initial payment for ${invoiceNo}`,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
        if (paymentMethod === 'cash') {
          recordCashMovement({
            type: 'purchase',
            amount: paidAmount,
            direction: 'out',
            description: `Purchase ${invoiceNo} (${supplierName})`,
            referenceType: 'purchase',
            referenceId: purchaseId,
            userId: req.user?.id,
            userName: req.user?.full_name || '',
          });
        }
      }

      return {
        purchase: tx.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId),
        createdItems,
      };
    });

    const purchaseRow = result.purchase as { invoice_no: string };
    for (const ci of result.createdItems) {
      logActivity(
        req.user,
        ci.type === 'spare_part' ? 'spare_parts.create' : 'products.create',
        ci.type === 'spare_part' ? 'spare_part' : 'product',
        `${ci.name} (via Purchase ${purchaseRow.invoice_no})`
      );
    }
    logActivity(req.user, 'purchases.create', 'purchase', purchaseRow.invoice_no);
    res.status(201).json(result.purchase);
  } catch (err) {
    const status = (err as { status?: number })?.status || 400;
    const msg = err instanceof Error ? err.message : 'Purchase creation failed';
    const isBarcodeConstraint = /unique constraint|barcode/i.test(msg);
    res.status(isBarcodeConstraint ? 409 : status).json({ error: msg });
  }
});

// ==================== REPAIRS & SPARE PART STATE MACHINE ====================
function recomputeRepairTotals(tx: ReturnType<typeof getDb>, repairId: number): void {
  const parts = tx
    .prepare(
      "SELECT COALESCE(SUM(quantity * unit_cost), 0) AS cost, COALESCE(SUM(quantity * unit_price), 0) AS charge FROM repair_parts WHERE repair_id = ? AND state IN ('reserved','consumed')"
    )
    .get(repairId) as { cost: number; charge: number };
  const repair = tx
    .prepare('SELECT labor_cost, paid_amount FROM repairs WHERE id = ?')
    .get(repairId) as { labor_cost: number; paid_amount: number };
  const total = round2((repair.labor_cost || 0) + (parts.charge || 0));
  const remaining = Math.max(0, round2(total - (repair.paid_amount || 0)));
  const payStatus = remaining === 0 && total >= 0 ? (repair.paid_amount > 0 || total === 0 ? 'paid' : 'unpaid') : repair.paid_amount > 0 ? 'partial' : 'unpaid';
  tx.prepare(
    'UPDATE repairs SET parts_cost = ?, parts_charge = ?, total_price = ?, remaining_balance = ?, payment_status = ?, updated_at = ? WHERE id = ?'
  ).run(round2(parts.cost), round2(parts.charge), total, remaining, payStatus, new Date().toISOString(), repairId);
}

operationsRouter.get('/repairs', requireAuth, requirePerm('repairs.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (q) {
    where.push(
      '(r.ticket_no LIKE ? OR r.customer_name LIKE ? OR r.customer_phone LIKE ? OR r.imei LIKE ? OR r.brand LIKE ? OR r.model LIKE ?)'
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  const rows = db
    .prepare(
      `SELECT r.*,
              e.expense_no AS loss_expense_no,
              e.amount AS loss_amount,
              e.description AS loss_description,
              e.expense_date AS loss_date,
              e.responsible_name AS loss_user_name
       FROM repairs r
       LEFT JOIN expenses e ON e.repair_id = r.id AND e.category = 'Repair Loss'
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY r.id DESC
       LIMIT 300`
    )
    .all(...params);
  res.json(rows);
});

// Failed Repairs list (single-source-of-truth joined with expenses.category = 'Repair Loss')
operationsRouter.get('/repairs/failed', requireAuth, requirePerm('repairs.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const where = ["r.status = 'failed'"];
  const params: Array<string | number> = [];
  if (q) {
    where.push('(r.ticket_no LIKE ? OR r.customer_name LIKE ? OR r.brand LIKE ? OR r.model LIKE ? OR e.description LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const rows = db
    .prepare(
      `SELECT r.id AS repair_id, r.ticket_no, r.customer_name, r.customer_phone, r.brand, r.model, r.imei, r.technician_name,
              e.id AS expense_id, e.expense_no, e.amount AS loss_amount, e.description AS loss_description,
              e.expense_date AS loss_date, e.responsible_name AS recorded_by, e.created_at AS recorded_at
       FROM repairs r
       LEFT JOIN expenses e ON e.repair_id = r.id AND e.category = 'Repair Loss'
       WHERE ${where.join(' AND ')}
       ORDER BY COALESCE(e.id, r.id) DESC
       LIMIT 300`
    )
    .all(...params);
  res.json(rows);
});

// Unified Repair Losses list (both standalone 2-field entries and legacy failed-repair losses)
// Single canonical record in expenses (category = 'Repair Loss', payment_method = 'non_cash')
operationsRouter.get('/repairs/losses', requireAuth, requirePerm('repairs.view'), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const where = ["e.category = 'Repair Loss'"];
  const params: Array<string | number> = [];
  if (q) {
    where.push('(e.expense_no LIKE ? OR e.description LIKE ? OR e.responsible_name LIKE ? OR r.ticket_no LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const rows = db
    .prepare(
      `SELECT e.id AS expense_id, e.expense_no, e.amount AS loss_amount, e.description AS loss_description,
              e.expense_date AS loss_date, e.responsible_name AS recorded_by, e.created_at AS recorded_at,
              e.repair_id, r.ticket_no, r.brand, r.model, r.customer_name
       FROM expenses e
       LEFT JOIN repairs r ON r.id = e.repair_id
       WHERE ${where.join(' AND ')}
       ORDER BY e.id DESC
       LIMIT 300`
    )
    .all(...params);
  res.json(rows);
});

// Record a standalone Repair Loss using ONLY TWO manual fields: amount and description.
// Auto-saves date, time, and responsible user. ZERO cash movement. ZERO inventory change.
operationsRouter.post('/repairs/losses', requireAuth, requirePerm('repairs.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const amount = round2(Number(b.amount) || 0);
  const description = String(b.description || '').trim();
  const idempotencyKey = String(b.idempotency_key || '').trim() || null;

  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Loss amount must be greater than zero.' });
    return;
  }
  if (!description) {
    res.status(400).json({ error: 'Loss description is required.' });
    return;
  }

  try {
    const created = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare('SELECT id FROM expenses WHERE idempotency_key = ?').get(idempotencyKey);
        if (dup) throw new Error('DUPLICATE_REPAIR_LOSS');
      }
      const now = new Date().toISOString();
      const expenseNo = nextDocNo('expense', 'EXP');
      const info = tx
        .prepare(
          `INSERT INTO expenses
           (expense_no, category, description, amount, payment_method, expense_date, responsible_name, notes, receipt_url, user_id, repair_id, idempotency_key, created_at)
           VALUES (?, 'Repair Loss', ?, ?, 'non_cash', ?, ?, '', '', ?, NULL, ?, ?)`
        )
        .run(
          expenseNo,
          description,
          amount,
          now.slice(0, 10),
          req.user?.full_name || req.user?.username || '',
          req.user?.id ?? null,
          idempotencyKey,
          now
        );
      return tx
        .prepare(
          `SELECT e.id AS expense_id, e.expense_no, e.amount AS loss_amount, e.description AS loss_description,
                  e.expense_date AS loss_date, e.responsible_name AS recorded_by, e.created_at AS recorded_at,
                  e.repair_id
           FROM expenses e WHERE e.id = ?`
        )
        .get(Number(info.lastInsertRowid));
    });

    logActivity(
      req.user,
      'repairs.loss_create',
      'expense',
      (created as { expense_no: string }).expense_no,
      `Repair Loss: ${amount} (${description})`
    );
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_REPAIR_LOSS') {
      res.status(409).json({ error: 'This repair loss was already recorded.' });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record repair loss' });
  }
});

operationsRouter.get('/repairs/:id', requireAuth, requirePerm('repairs.view'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const repair = db.prepare('SELECT * FROM repairs WHERE id = ?').get(id);
  if (!repair) {
    res.status(404).json({ error: 'Repair ticket not found.' });
    return;
  }
  const loss = db
    .prepare("SELECT * FROM expenses WHERE repair_id = ? AND category = 'Repair Loss' ORDER BY id DESC LIMIT 1")
    .get(id);
  res.json({
    repair,
    parts: db.prepare('SELECT * FROM repair_parts WHERE repair_id = ? ORDER BY id ASC').all(id),
    payments: db
      .prepare("SELECT * FROM payments WHERE reference_type = 'repair' AND reference_id = ? ORDER BY id ASC")
      .all(id),
    loss: loss || null,
  });
});

operationsRouter.post('/repairs', requireAuth, requirePerm('repairs.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const customerName = String(b.customer_name || '').trim();
  if (!customerName) {
    res.status(400).json({ error: 'Customer name is required.' });
    return;
  }
  const db = getDb();
  const settings = getAllSettings();
  const now = new Date().toISOString();
  const ticketNo = nextDocNo('repair', String(settings.repair_prefix || 'REP'));

  let photos: string[] = [];
  if (Array.isArray(b.photos)) {
    try {
      photos = b.photos
        .filter((x: unknown) => typeof x === 'string' && x)
        .slice(0, 5)
        .map((x: string) => saveBase64Image(x, 'rep'));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo' });
      return;
    }
  }

  let techName = '';
  if (b.technician_id) {
    const t = db.prepare('SELECT full_name FROM users WHERE id = ?').get(Number(b.technician_id)) as
      | { full_name: string }
      | undefined;
    techName = t?.full_name || '';
  }

  const laborCost = Math.max(0, round2(b.labor_cost || 0));
  const warrantyDays = Math.max(0, Number(b.warranty_days ?? settings.default_repair_warranty_days) || 0);

  const info = db
    .prepare(
      `INSERT INTO repairs
       (ticket_no, customer_id, customer_name, customer_phone, customer_address, brand, model, imei, color,
        device_condition, accessories_received, visible_damage, reported_problem, diagnosis, repair_description,
        internal_notes, customer_notes, photos_json, technician_id, technician_name, labor_cost, parts_cost,
        parts_charge, total_price, paid_amount, remaining_balance, payment_status, status, estimated_date,
        warranty_days, user_id, user_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, 'unpaid', 'received', ?, ?, ?, ?, ?, ?)`
    )
    .run(
      ticketNo,
      b.customer_id ? Number(b.customer_id) : null,
      customerName,
      String(b.customer_phone || '').trim(),
      String(b.customer_address || '').trim(),
      String(b.brand || '').trim(),
      String(b.model || '').trim(),
      String(b.imei || '').trim(),
      String(b.color || '').trim(),
      String(b.device_condition || '').trim(),
      String(b.accessories_received || '').trim(),
      String(b.visible_damage || '').trim(),
      String(b.reported_problem || '').trim(),
      String(b.diagnosis || '').trim(),
      String(b.repair_description || '').trim(),
      String(b.internal_notes || '').trim(),
      String(b.customer_notes || '').trim(),
      JSON.stringify(photos),
      b.technician_id ? Number(b.technician_id) : null,
      techName,
      laborCost,
      laborCost,
      laborCost,
      String(b.estimated_date || '').trim(),
      warrantyDays,
      req.user?.id ?? null,
      req.user?.full_name || '',
      now,
      now
    );

  const repairId = Number(info.lastInsertRowid);
  logActivity(req.user, 'repairs.create', 'repair', ticketNo, `${b.brand || ''} ${b.model || ''}`);
  res.status(201).json(db.prepare('SELECT * FROM repairs WHERE id = ?').get(repairId));
});

operationsRouter.put('/repairs/:id', requireAuth, requirePerm('repairs.manage'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};

  try {
    const updated = withTransaction((tx) => {
      const existing = tx.prepare('SELECT * FROM repairs WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) throw new Error('Repair ticket not found.');

      if (existing.status === 'failed' && b.status && b.status !== 'failed') {
        throw new Error('Failed repairs cannot be reopened through status edit.');
      }

      const validStatuses = [
        'received',
        'waiting_diagnosis',
        'diagnosed',
        'waiting_approval',
        'waiting_parts',
        'in_progress',
        'ready',
        'delivered',
        'cancelled',
      ];
      const newStatus = existing.status === 'failed' ? 'failed' : validStatuses.includes(b.status) ? String(b.status) : String(existing.status);
      const now = new Date().toISOString();

      let techName = String(existing.technician_name || '');
      const techId = b.technician_id !== undefined ? (b.technician_id ? Number(b.technician_id) : null) : (existing.technician_id as number | null);
      if (techId) {
        const t = tx.prepare('SELECT full_name FROM users WHERE id = ?').get(techId) as { full_name: string } | undefined;
        techName = t?.full_name || '';
      } else {
        techName = '';
      }

      // If cancelling, AUTOMATICALLY release all RESERVED spare parts back to available_qty!
      if (newStatus === 'cancelled' && existing.status !== 'cancelled') {
        const reservedParts = tx
          .prepare("SELECT * FROM repair_parts WHERE repair_id = ? AND state = 'reserved'")
          .all(id) as Array<{ id: number; spare_part_id: number; part_name: string; quantity: number }>;
        for (const rp of reservedParts) {
          const sp = tx
            .prepare('SELECT available_qty, reserved_qty FROM spare_parts WHERE id = ?')
            .get(rp.spare_part_id) as { available_qty: number; reserved_qty: number };
          const newAvail = round2(sp.available_qty + rp.quantity);
          const newRes = Math.max(0, round2(sp.reserved_qty - rp.quantity));
          tx.prepare(
            'UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?'
          ).run(newAvail, newRes, now, rp.spare_part_id);
          tx.prepare(
            "UPDATE repair_parts SET state = 'released', released_at = ? WHERE id = ?"
          ).run(now, rp.id);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('spare_part', ?, ?, 'repair_release', ?, ?, ?, ?, 'repair', ?, ?, ?, ?)`
          ).run(
            rp.spare_part_id,
            rp.part_name,
            rp.quantity,
            sp.available_qty,
            newAvail,
            `Repair ${existing.ticket_no} cancelled — released reserved part`,
            id,
            req.user?.id ?? null,
            req.user?.full_name || '',
            now
          );
        }
      }

      const completedDate =
        ['ready', 'delivered'].includes(newStatus) && !existing.completed_date
          ? now.slice(0, 10)
          : String(existing.completed_date || '');
      const deliveredDate =
        newStatus === 'delivered' && !existing.delivered_date
          ? now.slice(0, 10)
          : String(existing.delivered_date || '');

      const warrantyDays = Math.max(0, Number(b.warranty_days ?? existing.warranty_days) || 0);

      tx.prepare(
        `UPDATE repairs SET
          customer_name = ?, customer_phone = ?, customer_address = ?, brand = ?, model = ?, imei = ?,
          color = ?, device_condition = ?, accessories_received = ?, visible_damage = ?, reported_problem = ?,
          diagnosis = ?, repair_description = ?, internal_notes = ?, customer_notes = ?,
          technician_id = ?, technician_name = ?, labor_cost = ?, status = ?, estimated_date = ?,
          completed_date = ?, delivered_date = ?, warranty_days = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(b.customer_name ?? existing.customer_name).trim(),
        String(b.customer_phone ?? existing.customer_phone).trim(),
        String(b.customer_address ?? existing.customer_address).trim(),
        String(b.brand ?? existing.brand).trim(),
        String(b.model ?? existing.model).trim(),
        String(b.imei ?? existing.imei).trim(),
        String(b.color ?? existing.color).trim(),
        String(b.device_condition ?? existing.device_condition).trim(),
        String(b.accessories_received ?? existing.accessories_received).trim(),
        String(b.visible_damage ?? existing.visible_damage).trim(),
        String(b.reported_problem ?? existing.reported_problem).trim(),
        String(b.diagnosis ?? existing.diagnosis).trim(),
        String(b.repair_description ?? existing.repair_description).trim(),
        String(b.internal_notes ?? existing.internal_notes).trim(),
        String(b.customer_notes ?? existing.customer_notes).trim(),
        techId,
        techName,
        Math.max(0, round2(b.labor_cost ?? existing.labor_cost)),
        newStatus,
        String(b.estimated_date ?? existing.estimated_date).trim(),
        completedDate,
        deliveredDate,
        warrantyDays,
        now,
        id
      );

      recomputeRepairTotals(tx, id);

      // Auto-create repair warranty upon delivery if not already created
      if (newStatus === 'delivered' && warrantyDays > 0) {
        const existsW = tx
          .prepare("SELECT 1 FROM warranties WHERE source_type = 'repair' AND source_id = ?")
          .get(id);
        if (!existsW) {
          const end = addDays(now, warrantyDays);
          tx.prepare(
            `INSERT INTO warranties
             (warranty_no, type, source_type, source_id, source_no, customer_id, customer_name, customer_phone,
              item_name, imei, start_date, end_date, duration_days, status, notes, created_at)
             VALUES (?, 'repair', 'repair', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
          ).run(
            nextDocNo('warranty', 'WRN'),
            id,
            String(existing.ticket_no),
            existing.customer_id as number | null,
            String(b.customer_name ?? existing.customer_name),
            String(b.customer_phone ?? existing.customer_phone),
            `${String(b.brand ?? existing.brand)} ${String(b.model ?? existing.model)} — ${String(b.repair_description ?? existing.reported_problem)}`.trim(),
            String(b.imei ?? existing.imei),
            now.slice(0, 10),
            end.slice(0, 10),
            warrantyDays,
            `Repair warranty for ticket ${existing.ticket_no}`,
            now
          );
        }
      }

      return tx.prepare('SELECT * FROM repairs WHERE id = ?').get(id);
    });

    logActivity(req.user, 'repairs.update', 'repair', id, `Status: ${(updated as { status: string }).status}`);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
  }
});

// Mark a repair as Failed and record EXACTLY ONE Repair Loss expense (NO cash register movement, NO double counting!)
operationsRouter.post('/repairs/:id/fail', requireAuth, requirePerm('repairs.manage'), (req: AuthedRequest, res) => {
  const repairId = Number(req.params.id);
  const lossAmount = round2(Number(req.body?.loss_amount) || 0);
  const description = String(req.body?.description || '').trim();

  if (lossAmount <= 0) {
    res.status(400).json({ error: 'Loss amount must be greater than zero.' });
    return;
  }
  if (!description) {
    res.status(400).json({ error: 'Loss description is required.' });
    return;
  }

  try {
    const result = withTransaction((tx) => {
      const repair = tx.prepare('SELECT * FROM repairs WHERE id = ?').get(repairId) as
        | { id: number; ticket_no: string; status: string; brand: string; model: string }
        | undefined;
      if (!repair) throw new Error('Repair ticket not found.');
      if (repair.status === 'failed') throw new Error('This repair is already marked as failed.');
      if (repair.status === 'cancelled') throw new Error('Cancelled repairs cannot be marked as failed.');

      const existingLoss = tx
        .prepare("SELECT id FROM expenses WHERE repair_id = ? AND category = 'Repair Loss'")
        .get(repairId);
      if (existingLoss) throw new Error('A Repair Loss record already exists for this repair.');

      const now = new Date().toISOString();
      const expenseNo = nextDocNo('expense', 'EXP');

      // Release any unconsumed RESERVED spare parts back to available stock (NO damaged adjustment — no double counting!)
      const reservedParts = tx
        .prepare("SELECT * FROM repair_parts WHERE repair_id = ? AND state = 'reserved'")
        .all(repairId) as Array<{ id: number; spare_part_id: number; part_name: string; quantity: number }>;
      for (const rp of reservedParts) {
        const sp = tx
          .prepare('SELECT available_qty, reserved_qty FROM spare_parts WHERE id = ?')
          .get(rp.spare_part_id) as { available_qty: number; reserved_qty: number };
        const newAvail = round2(sp.available_qty + rp.quantity);
        const newRes = Math.max(0, round2(sp.reserved_qty - rp.quantity));
        tx.prepare('UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?').run(
          newAvail,
          newRes,
          now,
          rp.spare_part_id
        );
        tx.prepare("UPDATE repair_parts SET state = 'released', released_at = ? WHERE id = ?").run(now, rp.id);
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('spare_part', ?, ?, 'repair_release', ?, ?, ?, ?, 'repair', ?, ?, ?, ?)`
        ).run(
          rp.spare_part_id,
          rp.part_name,
          rp.quantity,
          sp.available_qty,
          newAvail,
          `Repair ${repair.ticket_no} failed — released reserved part`,
          repairId,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
      }

      // Mark repair as failed & clear active remaining balance
      tx.prepare(
        "UPDATE repairs SET status = 'failed', remaining_balance = 0, updated_at = ? WHERE id = ?"
      ).run(now, repairId);

      // Insert EXACTLY ONE Repair Loss expense row — non_cash so ZERO cash drawer movement occurs!
      const expInfo = tx
        .prepare(
          `INSERT INTO expenses
           (expense_no, category, description, amount, payment_method, expense_date, responsible_name, notes, receipt_url, user_id, repair_id, created_at)
           VALUES (?, 'Repair Loss', ?, ?, 'non_cash', ?, ?, ?, '', ?, ?, ?)`
        )
        .run(
          expenseNo,
          description,
          lossAmount,
          now.slice(0, 10),
          req.user?.full_name || req.user?.username || '',
          `Repair ${repair.ticket_no} (${repair.brand} ${repair.model})`.trim(),
          req.user?.id ?? null,
          repairId,
          now
        );

      return {
        repair: tx.prepare('SELECT * FROM repairs WHERE id = ?').get(repairId),
        expense: tx.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(expInfo.lastInsertRowid)),
      };
    });

    logActivity(
      req.user,
      'repairs.fail',
      'repair',
      repairId,
      `Marked failed — Repair Loss: ${lossAmount} (${description})`
    );
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record repair loss' });
  }
});

// Reserve a spare part for a repair (moves available_qty -> reserved_qty)
operationsRouter.post(
  '/repairs/:id/parts',
  requireAuth,
  requirePerm('repairs.manage'),
  (req: AuthedRequest, res) => {
    const repairId = Number(req.params.id);
    const sparePartId = Number(req.body?.spare_part_id);
    const qty = round2(Number(req.body?.quantity) || 1);
    if (!sparePartId || qty <= 0) {
      res.status(400).json({ error: 'Valid spare part and positive quantity are required.' });
      return;
    }

    try {
      const result = withTransaction((tx) => {
        const repair = tx.prepare('SELECT id, ticket_no, status FROM repairs WHERE id = ?').get(repairId) as
          | { id: number; ticket_no: string; status: string }
          | undefined;
        if (!repair) throw new Error('Repair ticket not found.');
        if (repair.status === 'cancelled' || repair.status === 'failed') {
          throw new Error(`Cannot add parts to a ${repair.status} repair.`);
        }

        const sp = tx.prepare('SELECT * FROM spare_parts WHERE id = ?').get(sparePartId) as
          | {
              id: number;
              name: string;
              sku: string;
              barcode: string;
              quality: string;
              available_qty: number;
              reserved_qty: number;
              purchase_price: number;
              selling_price: number;
            }
          | undefined;
        if (!sp) throw new Error('Spare part not found.');
        if (sp.available_qty < qty) {
          throw new Error(`Insufficient available stock for "${sp.name}". Available: ${sp.available_qty}`);
        }

        const now = new Date().toISOString();
        const unitPrice = round2(req.body?.unit_price ?? sp.selling_price);
        const newAvail = round2(sp.available_qty - qty);
        const newRes = round2(sp.reserved_qty + qty);

        tx.prepare(
          'UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?'
        ).run(newAvail, newRes, now, sp.id);

        const info = tx
          .prepare(
            `INSERT INTO repair_parts
             (repair_id, spare_part_id, part_name, sku, barcode, quality, quantity, unit_cost, unit_price, state, reserved_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?)`
          )
          .run(repairId, sp.id, sp.name, sp.sku, sp.barcode, sp.quality, qty, sp.purchase_price, unitPrice, now);

        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('spare_part', ?, ?, 'repair_reserve', ?, ?, ?, ?, 'repair', ?, ?, ?, ?)`
        ).run(
          sp.id,
          sp.name,
          -qty,
          sp.available_qty,
          newAvail,
          `Reserved for repair ${repair.ticket_no}`,
          repairId,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );

        recomputeRepairTotals(tx, repairId);
        return tx.prepare('SELECT * FROM repair_parts WHERE id = ?').get(Number(info.lastInsertRowid));
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Reserve failed' });
    }
  }
);

// Consume a RESERVED spare part (strictly idempotent: only transitions reserved -> consumed ONCE!)
operationsRouter.post(
  '/repairs/:id/parts/:partLineId/consume',
  requireAuth,
  requirePerm('repairs.consume_parts'),
  (req: AuthedRequest, res) => {
    const repairId = Number(req.params.id);
    const lineId = Number(req.params.partLineId);

    try {
      withTransaction((tx) => {
        const line = tx
          .prepare('SELECT * FROM repair_parts WHERE id = ? AND repair_id = ?')
          .get(lineId, repairId) as
          | { id: number; spare_part_id: number; part_name: string; quantity: number; state: string }
          | undefined;
        if (!line) throw new Error('Repair part line not found.');
        if (line.state === 'consumed') throw new Error('This part has already been consumed (prevented double deduction).');
        if (line.state !== 'reserved') throw new Error('Only reserved parts can be consumed.');

        const repair = tx.prepare('SELECT ticket_no FROM repairs WHERE id = ?').get(repairId) as {
          ticket_no: string;
        };
        const sp = tx
          .prepare('SELECT reserved_qty, available_qty FROM spare_parts WHERE id = ?')
          .get(line.spare_part_id) as { reserved_qty: number; available_qty: number };

        const now = new Date().toISOString();
        const newRes = Math.max(0, round2(sp.reserved_qty - line.quantity));
        // NOTE: available_qty was already reduced when reserved! So here we ONLY clear reserved_qty — NEVER deduct available_qty twice!
        tx.prepare('UPDATE spare_parts SET reserved_qty = ?, updated_at = ? WHERE id = ?').run(
          newRes,
          now,
          line.spare_part_id
        );
        tx.prepare(
          "UPDATE repair_parts SET state = 'consumed', consumed_at = ? WHERE id = ? AND state = 'reserved'"
        ).run(now, lineId);
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('spare_part', ?, ?, 'repair_consume', 0, ?, ?, ?, 'repair', ?, ?, ?, ?)`
        ).run(
          line.spare_part_id,
          line.part_name,
          sp.available_qty,
          sp.available_qty,
          `Consumed in repair ${repair.ticket_no} (reserved → consumed, no double deduction)`,
          repairId,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
        recomputeRepairTotals(tx, repairId);
      });
      logActivity(req.user, 'repairs.consume_part', 'repair', repairId, `Line ${lineId}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Consume failed' });
    }
  }
);

// Release a RESERVED spare part back to available_qty
operationsRouter.post(
  '/repairs/:id/parts/:partLineId/release',
  requireAuth,
  requirePerm('repairs.manage'),
  (req: AuthedRequest, res) => {
    const repairId = Number(req.params.id);
    const lineId = Number(req.params.partLineId);

    try {
      withTransaction((tx) => {
        const line = tx
          .prepare('SELECT * FROM repair_parts WHERE id = ? AND repair_id = ?')
          .get(lineId, repairId) as
          | { id: number; spare_part_id: number; part_name: string; quantity: number; state: string }
          | undefined;
        if (!line) throw new Error('Repair part line not found.');
        if (line.state !== 'reserved') throw new Error('Only reserved parts can be released.');

        const repair = tx.prepare('SELECT ticket_no FROM repairs WHERE id = ?').get(repairId) as {
          ticket_no: string;
        };
        const sp = tx
          .prepare('SELECT available_qty, reserved_qty FROM spare_parts WHERE id = ?')
          .get(line.spare_part_id) as { available_qty: number; reserved_qty: number };

        const now = new Date().toISOString();
        const newAvail = round2(sp.available_qty + line.quantity);
        const newRes = Math.max(0, round2(sp.reserved_qty - line.quantity));
        tx.prepare(
          'UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?'
        ).run(newAvail, newRes, now, line.spare_part_id);
        tx.prepare(
          "UPDATE repair_parts SET state = 'released', released_at = ? WHERE id = ? AND state = 'reserved'"
        ).run(now, lineId);
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('spare_part', ?, ?, 'repair_release', ?, ?, ?, ?, 'repair', ?, ?, ?, ?)`
        ).run(
          line.spare_part_id,
          line.part_name,
          line.quantity,
          sp.available_qty,
          newAvail,
          `Released from repair ${repair.ticket_no}`,
          repairId,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
        recomputeRepairTotals(tx, repairId);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Release failed' });
    }
  }
);

// Record payment on a repair ticket
operationsRouter.post('/repairs/:id/payments', requireAuth, requirePerm('debts.manage'), (req: AuthedRequest, res) => {
  const repairId = Number(req.params.id);
  const amount = round2(Number(req.body?.amount) || 0);
  const method = ['cash', 'card', 'transfer', 'other'].includes(req.body?.method) ? req.body.method : 'cash';
  const idempotencyKey = req.body?.idempotency_key ? String(req.body.idempotency_key) : null;
  if (amount <= 0) {
    res.status(400).json({ error: 'Payment amount must be greater than zero.' });
    return;
  }

  try {
    const payment = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare('SELECT id FROM payments WHERE idempotency_key = ?').get(idempotencyKey);
        if (dup) throw new Error('Duplicate payment detected.');
      }
      const repair = tx.prepare('SELECT * FROM repairs WHERE id = ?').get(repairId) as
        | { id: number; ticket_no: string; customer_id: number | null; customer_name: string; paid_amount: number; remaining_balance: number }
        | undefined;
      if (!repair) throw new Error('Repair ticket not found.');
      const applied = Math.min(amount, repair.remaining_balance > 0 ? repair.remaining_balance : amount);
      const now = new Date().toISOString();
      const payNo = nextDocNo('payment', 'PAY');

      const info = tx
        .prepare(
          `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, notes, user_id, user_name, idempotency_key, created_at)
           VALUES (?, 'customer', ?, ?, 'repair', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          payNo,
          repair.customer_id,
          repair.customer_name,
          repairId,
          repair.ticket_no,
          applied,
          method,
          String(req.body?.notes || '').trim(),
          req.user?.id ?? null,
          req.user?.full_name || '',
          idempotencyKey,
          now
        );

      tx.prepare('UPDATE repairs SET paid_amount = ROUND(paid_amount + ?, 2), updated_at = ? WHERE id = ?').run(
        applied,
        now,
        repairId
      );
      recomputeRepairTotals(tx, repairId);

      if (method === 'cash') {
        recordCashMovement({
          type: 'repair_payment',
          amount: applied,
          direction: 'in',
          description: `Repair Payment ${repair.ticket_no} (${repair.customer_name})`,
          referenceType: 'repair',
          referenceId: repairId,
          userId: req.user?.id,
          userName: req.user?.full_name || '',
        });
      }

      return tx.prepare('SELECT * FROM payments WHERE id = ?').get(Number(info.lastInsertRowid));
    });
    res.status(201).json(payment);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Payment failed' });
  }
});

// ==================== DEBTS & PAYMENTS ====================
operationsRouter.get('/debts/summary', requireAuth, requirePerm('debts.view'), (_req, res) => {
  const db = getDb();
  const customerDebts = db
    .prepare(
      `SELECT 'sale' AS source_type, id AS source_id, invoice_no AS doc_no, customer_id, customer_name, customer_phone, total, paid_amount, remaining_balance, created_at
       FROM sales WHERE remaining_balance > 0 AND status != 'cancelled'
       UNION ALL
       SELECT 'repair' AS source_type, id AS source_id, ticket_no AS doc_no, customer_id, customer_name, customer_phone, total_price AS total, paid_amount, remaining_balance, created_at
       FROM repairs WHERE remaining_balance > 0 AND status NOT IN ('cancelled','failed')
       ORDER BY created_at DESC`
    )
    .all();

  const supplierDebts = db
    .prepare(
      `SELECT 'purchase' AS source_type, id AS source_id, invoice_no AS doc_no, supplier_id, supplier_name, total, paid_amount, remaining_balance, purchase_date AS created_at
       FROM purchases WHERE remaining_balance > 0 AND status != 'cancelled'
       ORDER BY created_at DESC`
    )
    .all();

  const recentPayments = db.prepare('SELECT * FROM payments ORDER BY id DESC LIMIT 100').all();
  res.json({ customerDebts, supplierDebts, recentPayments });
});

operationsRouter.post('/debts/pay', requireAuth, requirePerm('debts.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const sourceType = String(b.source_type || '');
  const sourceId = Number(b.source_id);
  const amount = round2(Number(b.amount) || 0);
  const method = ['cash', 'card', 'transfer', 'other'].includes(b.method) ? b.method : 'cash';
  const idempotencyKey = b.idempotency_key ? String(b.idempotency_key) : null;

  if (!['sale', 'repair', 'purchase'].includes(sourceType) || !sourceId || amount <= 0) {
    res.status(400).json({ error: 'Valid invoice/ticket and positive payment amount are required.' });
    return;
  }

  try {
    const payment = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare('SELECT id FROM payments WHERE idempotency_key = ?').get(idempotencyKey);
        if (dup) throw new Error('Duplicate payment prevented.');
      }

      const now = new Date().toISOString();
      const payNo = nextDocNo('payment', 'PAY');

      if (sourceType === 'sale') {
        const s = tx.prepare('SELECT * FROM sales WHERE id = ?').get(sourceId) as {
          id: number;
          invoice_no: string;
          customer_id: number | null;
          customer_name: string;
          remaining_balance: number;
        };
        if (!s) throw new Error('Sale not found.');
        if (s.remaining_balance <= 0) throw new Error('Sale is already fully paid.');
        const applied = Math.min(amount, s.remaining_balance);
        const newRem = round2(s.remaining_balance - applied);
        tx.prepare(
          'UPDATE sales SET paid_amount = ROUND(paid_amount + ?, 2), remaining_balance = ?, payment_status = ? WHERE id = ?'
        ).run(applied, newRem, newRem === 0 ? 'paid' : 'partial', sourceId);

        const info = tx
          .prepare(
            `INSERT INTO payments
             (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
              amount, method, notes, user_id, user_name, idempotency_key, created_at)
             VALUES (?, 'customer', ?, ?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(payNo, s.customer_id, s.customer_name, sourceId, s.invoice_no, applied, method, String(b.notes || ''), req.user?.id ?? null, req.user?.full_name || '', idempotencyKey, now);
        if (method === 'cash') {
          recordCashMovement({
            type: 'customer_payment',
            amount: applied,
            direction: 'in',
            description: `Customer Payment ${s.invoice_no} (${s.customer_name})`,
            referenceType: 'sale',
            referenceId: sourceId,
            userId: req.user?.id,
            userName: req.user?.full_name || '',
          });
        }
        return tx.prepare('SELECT * FROM payments WHERE id = ?').get(Number(info.lastInsertRowid));
      }

      if (sourceType === 'repair') {
        const r = tx.prepare('SELECT * FROM repairs WHERE id = ?').get(sourceId) as {
          id: number;
          ticket_no: string;
          customer_id: number | null;
          customer_name: string;
          remaining_balance: number;
        };
        if (!r) throw new Error('Repair ticket not found.');
        if (r.remaining_balance <= 0) throw new Error('Repair is already fully paid.');
        const applied = Math.min(amount, r.remaining_balance);
        tx.prepare('UPDATE repairs SET paid_amount = ROUND(paid_amount + ?, 2), updated_at = ? WHERE id = ?').run(applied, now, sourceId);
        recomputeRepairTotals(tx, sourceId);

        const info = tx
          .prepare(
            `INSERT INTO payments
             (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
              amount, method, notes, user_id, user_name, idempotency_key, created_at)
             VALUES (?, 'customer', ?, ?, 'repair', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(payNo, r.customer_id, r.customer_name, sourceId, r.ticket_no, applied, method, String(b.notes || ''), req.user?.id ?? null, req.user?.full_name || '', idempotencyKey, now);
        if (method === 'cash') {
          recordCashMovement({
            type: 'repair_payment',
            amount: applied,
            direction: 'in',
            description: `Repair Payment ${r.ticket_no} (${r.customer_name})`,
            referenceType: 'repair',
            referenceId: sourceId,
            userId: req.user?.id,
            userName: req.user?.full_name || '',
          });
        }
        return tx.prepare('SELECT * FROM payments WHERE id = ?').get(Number(info.lastInsertRowid));
      }

      // purchase
      const p = tx.prepare('SELECT * FROM purchases WHERE id = ?').get(sourceId) as {
        id: number;
        invoice_no: string;
        supplier_id: number | null;
        supplier_name: string;
        remaining_balance: number;
      };
      if (!p) throw new Error('Purchase not found.');
      if (p.remaining_balance <= 0) throw new Error('Purchase is already fully paid.');
      const applied = Math.min(amount, p.remaining_balance);
      const newRem = round2(p.remaining_balance - applied);
      tx.prepare(
        'UPDATE purchases SET paid_amount = ROUND(paid_amount + ?, 2), remaining_balance = ?, payment_status = ? WHERE id = ?'
      ).run(applied, newRem, newRem === 0 ? 'paid' : 'partial', sourceId);

      const info = tx
        .prepare(
          `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, notes, user_id, user_name, idempotency_key, created_at)
           VALUES (?, 'supplier', ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(payNo, p.supplier_id, p.supplier_name, sourceId, p.invoice_no, applied, method, String(b.notes || ''), req.user?.id ?? null, req.user?.full_name || '', idempotencyKey, now);
      if (method === 'cash') {
        recordCashMovement({
          type: 'supplier_payment',
          amount: applied,
          direction: 'out',
          description: `Supplier Payment ${p.invoice_no} (${p.supplier_name})`,
          referenceType: 'purchase',
          referenceId: sourceId,
          userId: req.user?.id,
          userName: req.user?.full_name || '',
        });
      }
      return tx.prepare('SELECT * FROM payments WHERE id = ?').get(Number(info.lastInsertRowid));
    });
    res.status(201).json(payment);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Payment failed' });
  }
});

// ==================== RETURNS & EXCHANGES ====================
operationsRouter.get('/returns', requireAuth, requirePerm('returns.manage'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM returns ORDER BY id DESC LIMIT 300').all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      ...r,
      items: db.prepare('SELECT * FROM return_items WHERE return_id = ?').all(Number(r.id)),
    }))
  );
});

// Helper: compute net discounted unit price for a sale_item including prorated invoice-level sale_discount
function computeSaleItemNetUnit(
  tx: ReturnType<typeof getDb>,
  saleId: number,
  saleDiscount: number,
  si: { unit_price: number; quantity: number; discount: number }
): number {
  const lineNetBeforeSaleDisc = round2(si.unit_price * si.quantity - si.discount);
  const grossUnit = si.quantity > 0 ? lineNetBeforeSaleDisc / si.quantity : 0;
  if (!saleDiscount || saleDiscount <= 0) {
    return round2(grossUnit);
  }
  const agg = tx
    .prepare('SELECT COALESCE(SUM(unit_price * quantity - discount), 0) AS total_net FROM sale_items WHERE sale_id = ?')
    .get(saleId) as { total_net: number };
  const totalNet = Number(agg?.total_net) || 0;
  if (totalNet <= 0) return round2(grossUnit);
  const discountRatio = Math.min(1, Math.max(0, saleDiscount / totalNet));
  return round2(grossUnit * (1 - discountRatio));
}

// Helper: actual money paid on a sale (sum of payments table, fallback to sale.paid_amount)
function getSaleActualPaid(tx: ReturnType<typeof getDb>, saleId: number, salePaidFallback: number): number {
  const payRow = tx
    .prepare("SELECT COALESCE(SUM(amount), 0) AS amt FROM payments WHERE reference_type = 'sale' AND reference_id = ?")
    .get(saleId) as { amt: number };
  return round2(Math.max(Number(payRow?.amt) || 0, Number(salePaidFallback) || 0));
}

// Helper: prior actual refunds issued on a sale (excludes debt_applied)
function getSalePriorActualRefunded(tx: ReturnType<typeof getDb>, saleId: number): number {
  const row = tx
    .prepare(
      "SELECT COALESCE(SUM(actual_refunded), 0) AS amt FROM returns WHERE original_sale_id = ? AND type IN ('sale_return','exchange')"
    )
    .get(saleId) as { amt: number };
  return round2(Number(row?.amt) || 0);
}

// A. CUSTOMER RETURN / REFUND
operationsRouter.post('/returns', requireAuth, requirePerm('returns.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const originalSaleId = Number(b.original_sale_id);
  const returnItems = Array.isArray(b.items) ? b.items : [];
  const idempotencyKey = String(b.idempotency_key || '').trim() || null;

  if (!originalSaleId || returnItems.length === 0) {
    res.status(400).json({ error: 'Original sale and at least one returned item are required.' });
    return;
  }

  try {
    const created = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare('SELECT id FROM returns WHERE idempotency_key = ?').get(idempotencyKey);
        if (dup) throw new Error('DUPLICATE_RETURN');
      }

      const sale = tx.prepare('SELECT * FROM sales WHERE id = ?').get(originalSaleId) as
        | {
            id: number;
            invoice_no: string;
            customer_id: number | null;
            customer_name: string;
            status: string;
            sale_discount: number;
            paid_amount: number;
            remaining_balance: number;
            total: number;
          }
        | undefined;
      if (!sale) throw new Error('Original sale not found.');
      if (sale.status === 'cancelled') throw new Error('Cannot return a cancelled sale.');

      const now = new Date().toISOString();
      const returnNo = nextDocNo('return', 'RET');
      const requestedMethod = String(b.refund_method || 'cash');
      const refundMethod = ['cash', 'card', 'transfer', 'store_credit', 'debt_adjust', 'none'].includes(requestedMethod)
        ? requestedMethod
        : 'cash';

      let totalRefund = 0;
      const lines: Array<{
        sale_item_id: number;
        product_id: number;
        device_id: number | null;
        imei: string;
        product_name: string;
        qty: number;
        unit_price: number;
        cost_price: number;
        condition: 'good' | 'damaged';
      }> = [];

      for (const raw of returnItems) {
        const si = tx
          .prepare('SELECT * FROM sale_items WHERE id = ? AND sale_id = ?')
          .get(Number(raw.sale_item_id), originalSaleId) as
          | {
              id: number;
              product_id: number;
              device_id: number | null;
              imei: string;
              product_name: string;
              quantity: number;
              returned_qty: number;
              unit_price: number;
              cost_price: number;
              discount: number;
            }
          | undefined;
        if (!si) throw new Error('Sale item not found.');
        const qty = round2(Number(raw.quantity) || 0);
        const maxReturn = round2(si.quantity - si.returned_qty);
        if (qty <= 0 || qty > maxReturn) {
          throw new Error(`Invalid return quantity for "${si.product_name}". Max: ${maxReturn}`);
        }
        if (si.device_id) {
          const dev = tx
            .prepare('SELECT id, status FROM phone_devices WHERE id = ?')
            .get(si.device_id) as { id: number; status: string } | undefined;
          if (!dev || dev.status !== 'sold') {
            throw new Error(`Device IMEI ${si.imei || si.device_id} is not in sold state (prevents duplicate return).`);
          }
        }
        const netUnit = computeSaleItemNetUnit(tx, originalSaleId, Number(sale.sale_discount) || 0, si);
        const condition: 'good' | 'damaged' = raw.condition === 'damaged' ? 'damaged' : 'good';
        totalRefund = round2(totalRefund + qty * netUnit);
        lines.push({
          sale_item_id: si.id,
          product_id: si.product_id,
          device_id: si.device_id,
          imei: si.imei || '',
          product_name: si.product_name,
          qty,
          unit_price: netUnit,
          cost_price: si.cost_price,
          condition,
        });
      }

      // Debt-First Rule: apply return value against remaining_balance FIRST;
      // refund ONLY actual money paid (minus prior actual refunds)!
      const debtApplied = round2(Math.min(totalRefund, Math.max(0, Number(sale.remaining_balance) || 0)));
      const remainingAfterDebt = round2(Math.max(0, totalRefund - debtApplied));
      const actualPaid = getSaleActualPaid(tx, originalSaleId, sale.paid_amount);
      const priorRefunded = getSalePriorActualRefunded(tx, originalSaleId);
      const refundableCap = round2(Math.max(0, actualPaid - priorRefunded));
      const actualRefunded = round2(Math.min(remainingAfterDebt, refundableCap));

      if (actualRefunded > 0 && refundMethod === 'store_credit' && !sale.customer_id) {
        throw new Error('Store credit refund requires a registered customer on the original sale.');
      }
      const effectiveMethod = actualRefunded <= 0 ? (debtApplied > 0 ? 'debt_adjust' : 'none') : refundMethod;
      if (effectiveMethod === 'debt_adjust' && debtApplied <= 0 && actualRefunded > 0) {
        throw new Error('This invoice has no remaining balance to deduct from.');
      }

      const info = tx
        .prepare(
          `INSERT INTO returns
           (return_no, type, original_sale_id, original_invoice_no, customer_id, party_name,
            reason, total_refund, debt_applied, actual_refunded, exchange_diff, cash_received,
            refund_method, notes, idempotency_key, user_id, user_name, created_at)
           VALUES (?, 'sale_return', ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          returnNo,
          originalSaleId,
          sale.invoice_no,
          sale.customer_id,
          sale.customer_name,
          String(b.reason || '').trim(),
          totalRefund,
          debtApplied,
          actualRefunded,
          effectiveMethod,
          String(b.notes || '').trim(),
          idempotencyKey,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
      const returnId = Number(info.lastInsertRowid);

      for (const line of lines) {
        tx.prepare(
          'UPDATE sale_items SET returned_qty = ROUND(returned_qty + ?, 2) WHERE id = ?'
        ).run(line.qty, line.sale_item_id);

        const restocked = line.condition === 'good' ? 1 : 0;
        tx.prepare(
          `INSERT INTO return_items
           (return_id, item_type, item_id, sale_item_id, device_id, item_name, quantity, unit_price, cost_price, condition, restocked)
           VALUES (?, 'product', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          returnId,
          line.product_id,
          line.sale_item_id,
          line.device_id,
          line.product_name,
          line.qty,
          line.unit_price,
          line.cost_price,
          line.condition,
          restocked
        );

        const p = tx.prepare('SELECT quantity FROM products WHERE id = ?').get(line.product_id) as {
          quantity: number;
        };
        if (line.condition === 'good') {
          const newQty = round2(p.quantity + line.qty);
          tx.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(
            newQty,
            now,
            line.product_id
          );
          const consumptions = tx
            .prepare(
              `SELECT batch_id, qty FROM sale_item_batch_consumptions
               WHERE sale_item_id = ? ORDER BY id DESC`
            )
            .all(line.sale_item_id) as Array<{ batch_id: number; qty: number }>;
          let leftToRestore = line.qty;
          for (const c of consumptions) {
            if (leftToRestore <= 0) break;
            const take = Math.min(leftToRestore, c.qty);
            tx.prepare('UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty + ?, 2) WHERE id = ?').run(
              take,
              c.batch_id
            );
            leftToRestore = round2(leftToRestore - take);
          }
          if (leftToRestore > 0) {
            tx.prepare(
              `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
               VALUES ('product', ?, 'return', ?, ?, ?, ?, ?)`
            ).run(line.product_id, returnId, leftToRestore, leftToRestore, line.cost_price, now);
          }
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_good', ?, ?, ?, ?, 'return', ?, ?, ?, ?)`
          ).run(
            line.product_id,
            line.product_name,
            line.qty,
            p.quantity,
            newQty,
            `Good return ${returnNo} (${sale.invoice_no})`,
            returnId,
            req.user?.id ?? null,
            req.user?.full_name || '',
            now
          );
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'in_stock', sale_id = NULL, customer_id = NULL WHERE id = ?").run(
              line.device_id
            );
          }
        } else {
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_damaged', 0, ?, ?, ?, 'return', ?, ?, ?, ?)`
          ).run(
            line.product_id,
            line.product_name,
            p.quantity,
            p.quantity,
            `Damaged return ${returnNo} — NOT restocked`,
            returnId,
            req.user?.id ?? null,
            req.user?.full_name || '',
            now
          );
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'damaged' WHERE id = ?").run(line.device_id);
          }
        }

        // Void active warranty linked to the returned item/IMEI
        if (line.imei) {
          tx.prepare(
            "UPDATE warranties SET status = 'void', notes = notes || ? WHERE source_type = 'sale' AND source_id = ? AND imei = ? AND status = 'active'"
          ).run(`\n[VOIDED by return ${returnNo}]`, originalSaleId, line.imei);
        } else {
          tx.prepare(
            "UPDATE warranties SET status = 'void', notes = notes || ? WHERE source_type = 'sale' AND source_id = ? AND item_name = ? AND status = 'active'"
          ).run(`\n[VOIDED by return ${returnNo}]`, originalSaleId, line.product_name);
        }
      }

      // Reduce remaining balance FIRST
      if (debtApplied > 0) {
        const newBal = round2(Math.max(0, sale.remaining_balance - debtApplied));
        tx.prepare('UPDATE sales SET remaining_balance = ?, payment_status = ? WHERE id = ?').run(
          newBal,
          newBal === 0 ? 'paid' : 'partial',
          originalSaleId
        );
      }

      // Update sale status
      const remCheck = tx
        .prepare('SELECT COALESCE(SUM(quantity - returned_qty), 0) AS left_qty FROM sale_items WHERE sale_id = ?')
        .get(originalSaleId) as { left_qty: number };
      tx.prepare('UPDATE sales SET status = ? WHERE id = ?').run(
        remCheck.left_qty <= 0 ? 'returned' : 'partially_returned',
        originalSaleId
      );

      // Refund ONLY actualRefunded; ONLY 'cash' creates cash-out movement!
      if (actualRefunded > 0) {
        if (effectiveMethod === 'cash') {
          recordCashMovement({
            type: 'refund',
            amount: actualRefunded,
            direction: 'out',
            description: `Return Refund ${returnNo} (${sale.invoice_no})`,
            referenceType: 'return',
            referenceId: returnId,
            userId: req.user?.id,
            userName: req.user?.full_name || '',
          });
        } else if (effectiveMethod === 'store_credit' && sale.customer_id) {
          tx.prepare('UPDATE customers SET store_credit = ROUND(store_credit + ?, 2) WHERE id = ?').run(
            actualRefunded,
            sale.customer_id
          );
        }
      }

      return tx.prepare('SELECT * FROM returns WHERE id = ?').get(returnId);
    });

    logActivity(
      req.user,
      'returns.create',
      'return',
      (created as { return_no: string }).return_no,
      `Refund total: ${(created as { total_refund: number }).total_refund} (debt: ${(created as { debt_applied: number }).debt_applied}, refunded: ${(created as { actual_refunded: number }).actual_refunded})`
    );
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_RETURN') {
      res.status(409).json({ error: 'This return has already been processed.' });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Return failed' });
  }
});

// B. CUSTOMER EXCHANGE (Atomic linked return + replacement sale + exact price difference)
operationsRouter.post('/returns/exchange', requireAuth, requirePerm('returns.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const originalSaleId = Number(b.original_sale_id);
  const returnItems = Array.isArray(b.return_items) ? b.return_items : [];
  const replacementItems = Array.isArray(b.replacement_items) ? b.replacement_items : [];
  const idempotencyKey = String(b.idempotency_key || '').trim() || null;

  if (!originalSaleId || returnItems.length === 0 || replacementItems.length === 0) {
    res.status(400).json({ error: 'Original sale, at least one returned item, and at least one replacement item are required.' });
    return;
  }

  try {
    const result = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare('SELECT id FROM returns WHERE idempotency_key = ?').get(idempotencyKey);
        if (dup) throw new Error('DUPLICATE_EXCHANGE');
      }

      const settings = getAllSettings();
      const allowNegative = Boolean(settings.allow_negative_stock);
      const sale = tx.prepare('SELECT * FROM sales WHERE id = ?').get(originalSaleId) as
        | {
            id: number;
            invoice_no: string;
            customer_id: number | null;
            customer_name: string;
            customer_phone: string;
            status: string;
            sale_discount: number;
            paid_amount: number;
            remaining_balance: number;
          }
        | undefined;
      if (!sale) throw new Error('Original sale not found.');
      if (sale.status === 'cancelled') throw new Error('Cannot exchange a cancelled sale.');

      const now = new Date().toISOString();
      const returnNo = nextDocNo('return', 'EXC');
      const diffMethod = ['cash', 'card', 'transfer', 'store_credit', 'none'].includes(String(b.payment_method || 'cash'))
        ? String(b.payment_method || 'cash')
        : 'cash';

      // 1. Validate & compute return credit using prorated sale_discount
      let returnTotal = 0;
      const retLines: Array<{
        sale_item_id: number;
        product_id: number;
        device_id: number | null;
        imei: string;
        product_name: string;
        qty: number;
        unit_price: number;
        cost_price: number;
        condition: 'good' | 'damaged';
      }> = [];
      for (const raw of returnItems) {
        const si = tx
          .prepare('SELECT * FROM sale_items WHERE id = ? AND sale_id = ?')
          .get(Number(raw.sale_item_id), originalSaleId) as
          | {
              id: number;
              product_id: number;
              device_id: number | null;
              imei: string;
              product_name: string;
              quantity: number;
              returned_qty: number;
              unit_price: number;
              cost_price: number;
              discount: number;
            }
          | undefined;
        if (!si) throw new Error('Sale item not found.');
        const qty = round2(Number(raw.quantity) || 0);
        const maxRet = round2(si.quantity - si.returned_qty);
        if (qty <= 0 || qty > maxRet) {
          throw new Error(`Invalid return quantity for "${si.product_name}". Max: ${maxRet}`);
        }
        if (si.device_id) {
          const dev = tx.prepare('SELECT id, status FROM phone_devices WHERE id = ?').get(si.device_id) as
            | { id: number; status: string }
            | undefined;
          if (!dev || dev.status !== 'sold') {
            throw new Error(`Device IMEI ${si.imei || si.device_id} is not in sold state.`);
          }
        }
        const netUnit = computeSaleItemNetUnit(tx, originalSaleId, Number(sale.sale_discount) || 0, si);
        const condition: 'good' | 'damaged' = raw.condition === 'damaged' ? 'damaged' : 'good';
        returnTotal = round2(returnTotal + qty * netUnit);
        retLines.push({
          sale_item_id: si.id,
          product_id: si.product_id,
          device_id: si.device_id,
          imei: si.imei || '',
          product_name: si.product_name,
          qty,
          unit_price: netUnit,
          cost_price: si.cost_price,
          condition,
        });
      }

      // 2. Validate & prepare replacement items
      let exchangeTotal = 0;
      const repLines: Array<{
        product_id: number;
        device_id: number | null;
        imei: string;
        sku: string;
        barcode: string;
        product_name: string;
        qty: number;
        unit_price: number;
        cost_price: number;
        warranty_months: number;
      }> = [];
      for (const raw of replacementItems) {
        const qty = round2(Number(raw.quantity) || 0);
        if (qty <= 0) throw new Error('Replacement quantity must be positive.');
        const p = tx.prepare('SELECT * FROM products WHERE id = ?').get(Number(raw.product_id)) as
          | {
              id: number;
              sku: string;
              barcode: string;
              name: string;
              quantity: number;
              purchase_price: number;
              selling_price: number;
              warranty_months: number;
            }
          | undefined;
        if (!p) throw new Error('Replacement product not found.');
        let deviceId: number | null = raw.device_id ? Number(raw.device_id) : null;
        let imei = '';
        let unitCost = p.purchase_price;
        let warrantyMonths = Number(p.warranty_months) || 0;
        if (deviceId) {
          const dev = tx
            .prepare('SELECT id, imei, status, purchase_price, warranty_months FROM phone_devices WHERE id = ? AND product_id = ?')
            .get(deviceId, p.id) as
            | { id: number; imei: string; status: string; purchase_price: number; warranty_months: number }
            | undefined;
          if (!dev || dev.status !== 'in_stock') {
            throw new Error(`Replacement device IMEI is not available in stock.`);
          }
          if (qty !== 1) throw new Error('IMEI-tracked phone replacement must have quantity 1.');
          imei = dev.imei;
          unitCost = dev.purchase_price || p.purchase_price;
          warrantyMonths = dev.warranty_months || warrantyMonths;
        }
        if (!allowNegative && p.quantity < qty) {
          throw new Error(`Insufficient stock for replacement "${p.name}". Available: ${p.quantity}`);
        }
        const unitPrice = Math.max(0, round2(raw.unit_price ?? p.selling_price));
        exchangeTotal = round2(exchangeTotal + unitPrice * qty);
        repLines.push({
          product_id: p.id,
          device_id: deviceId,
          imei,
          sku: p.sku,
          barcode: p.barcode,
          product_name: p.name,
          qty,
          unit_price: unitPrice,
          cost_price: unitCost,
          warranty_months: warrantyMonths,
        });
      }

      // 3. Process returned items first (restock if good, update sale_items, void warranty)
      for (const line of retLines) {
        tx.prepare('UPDATE sale_items SET returned_qty = ROUND(returned_qty + ?, 2) WHERE id = ?').run(
          line.qty,
          line.sale_item_id
        );
        const p = tx.prepare('SELECT quantity FROM products WHERE id = ?').get(line.product_id) as {
          quantity: number;
        };
        if (line.condition === 'good') {
          const newQty = round2(p.quantity + line.qty);
          tx.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(newQty, now, line.product_id);
          const consumptions = tx
            .prepare('SELECT batch_id, qty FROM sale_item_batch_consumptions WHERE sale_item_id = ? ORDER BY id DESC')
            .all(line.sale_item_id) as Array<{ batch_id: number; qty: number }>;
          let left = line.qty;
          for (const c of consumptions) {
            if (left <= 0) break;
            const take = Math.min(left, c.qty);
            tx.prepare('UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty + ?, 2) WHERE id = ?').run(take, c.batch_id);
            left = round2(left - take);
          }
          if (left > 0) {
            tx.prepare(
              `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
               VALUES ('product', ?, 'return', NULL, ?, ?, ?, ?)`
            ).run(line.product_id, left, left, line.cost_price, now);
          }
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_good', ?, ?, ?, ?, 'exchange', NULL, ?, ?, ?)`
          ).run(line.product_id, line.product_name, line.qty, p.quantity, newQty, `Exchange return ${returnNo} (${sale.invoice_no})`, req.user?.id ?? null, req.user?.full_name || '', now);
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'in_stock', sale_id = NULL, customer_id = NULL WHERE id = ?").run(line.device_id);
          }
        } else {
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_damaged', 0, ?, ?, ?, 'exchange', NULL, ?, ?, ?)`
          ).run(line.product_id, line.product_name, p.quantity, p.quantity, `Damaged exchange return ${returnNo} — NOT restocked`, req.user?.id ?? null, req.user?.full_name || '', now);
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'damaged' WHERE id = ?").run(line.device_id);
          }
        }
        if (line.imei) {
          tx.prepare(
            "UPDATE warranties SET status = 'void', notes = notes || ? WHERE source_type = 'sale' AND source_id = ? AND imei = ? AND status = 'active'"
          ).run(`\n[VOIDED by exchange ${returnNo}]`, originalSaleId, line.imei);
        }
      }

      const remCheck = tx
        .prepare('SELECT COALESCE(SUM(quantity - returned_qty), 0) AS left_qty FROM sale_items WHERE sale_id = ?')
        .get(originalSaleId) as { left_qty: number };
      tx.prepare('UPDATE sales SET status = ? WHERE id = ?').run(
        remCheck.left_qty <= 0 ? 'returned' : 'partially_returned',
        originalSaleId
      );

      // 4. Create linked replacement sale invoice
      const exInvoiceNo = nextDocNo('sale', String(settings.invoice_prefix || 'INV'));
      const diff = round2(exchangeTotal - returnTotal); // > 0 customer pays, < 0 shop refunds
      const exSaleInfo = tx
        .prepare(
          `INSERT INTO sales
           (invoice_no, customer_id, customer_name, customer_phone, subtotal, item_discount_total, sale_discount,
            tax_rate, tax_amount, total, paid_amount, remaining_balance, payment_status, status, notes, user_id, cashier_name, created_at)
           VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, 0, 'paid', 'completed', ?, ?, ?, ?)`
        )
        .run(
          exInvoiceNo,
          sale.customer_id,
          sale.customer_name,
          sale.customer_phone,
          exchangeTotal,
          exchangeTotal,
          exchangeTotal,
          `Exchange ${returnNo} from ${sale.invoice_no}`,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
      const exSaleId = Number(exSaleInfo.lastInsertRowid);

      for (const rl of repLines) {
        const batches = tx
          .prepare(
            `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = 'product' AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
          )
          .all(rl.product_id) as Array<{ id: number; remaining_qty: number; unit_cost: number }>;
        const fifo = computeFifoConsumption(batches, rl.qty, rl.cost_price);
        const effCost = rl.device_id && rl.cost_price > 0 ? rl.cost_price : batches.length > 0 ? fifo.unit_cost : rl.cost_price;

        const siInfo = tx
          .prepare(
            `INSERT INTO sale_items
             (sale_id, product_id, device_id, imei, sku, barcode, product_name, quantity, unit_price, cost_price, discount, tax_amount, total, warranty_months, returned_qty)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 0)`
          )
          .run(exSaleId, rl.product_id, rl.device_id, rl.imei, rl.sku, rl.barcode, rl.product_name, rl.qty, rl.unit_price, effCost, round2(rl.unit_price * rl.qty), rl.warranty_months);
        const newSiId = Number(siInfo.lastInsertRowid);

        for (const slice of fifo.slices) {
          tx.prepare('UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?').run(slice.qty, slice.batch_id);
          tx.prepare('INSERT INTO sale_item_batch_consumptions (sale_item_id, batch_id, qty, unit_cost) VALUES (?, ?, ?, ?)').run(newSiId, slice.batch_id, slice.qty, slice.unit_cost);
        }
        const curP = tx.prepare('SELECT quantity FROM products WHERE id = ?').get(rl.product_id) as { quantity: number };
        const freshQty = round2(curP.quantity - rl.qty);
        if (!allowNegative && freshQty < 0) {
          throw new Error(`Insufficient stock for replacement "${rl.product_name}".`);
        }
        tx.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(freshQty, now, rl.product_id);
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('product', ?, ?, 'sale', ?, ?, ?, ?, 'sale', ?, ?, ?, ?)`
        ).run(rl.product_id, rl.product_name, -rl.qty, curP.quantity, freshQty, `Exchange Sale ${exInvoiceNo} (${returnNo})`, exSaleId, req.user?.id ?? null, req.user?.full_name || '', now);
        if (rl.device_id) {
          tx.prepare("UPDATE phone_devices SET status = 'sold', sale_id = ?, customer_id = ?, sale_date = ? WHERE id = ?").run(exSaleId, sale.customer_id, now.slice(0, 10), rl.device_id);
        }
        if (rl.warranty_months > 0) {
          const endDate = addMonths(now, rl.warranty_months);
          const durationDays = Math.round((new Date(endDate).getTime() - new Date(now).getTime()) / (1000 * 60 * 60 * 24));
          tx.prepare(
            `INSERT INTO warranties
             (warranty_no, type, source_type, source_id, source_no, customer_id, customer_name, customer_phone,
              item_name, imei, start_date, end_date, duration_days, status, notes, created_at)
             VALUES (?, 'product', 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '', ?)`
          ).run(nextDocNo('warranty', 'WRN'), exSaleId, exInvoiceNo, sale.customer_id, sale.customer_name, sale.customer_phone, rl.product_name, rl.imei, now.slice(0, 10), endDate.slice(0, 10), durationDays, now);
        }
      }

      // 5. Handle price difference cleanly (zero duplicate payment/refund)
      let debtApplied = 0;
      let actualRefunded = 0;
      let cashReceived = 0;
      let storedMethod = 'none';

      if (diff > 0) {
        // Customer pays the difference
        storedMethod = diffMethod === 'none' ? 'cash' : diffMethod;
        cashReceived = storedMethod === 'cash' ? diff : 0;
        tx.prepare(
          `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, split_group, notes, user_id, user_name, created_at)
           VALUES (?, 'customer', ?, ?, 'sale', ?, ?, ?, ?, '', ?, ?, ?, ?)`
        ).run(nextDocNo('payment', 'PAY'), sale.customer_id, sale.customer_name, exSaleId, exInvoiceNo, diff, storedMethod, `Exchange difference ${returnNo}`, req.user?.id ?? null, req.user?.full_name || '', now);
        if (storedMethod === 'cash') {
          recordCashMovement({
            type: 'sale',
            amount: diff,
            direction: 'in',
            description: `Exchange Diff In ${returnNo} (${exInvoiceNo})`,
            referenceType: 'exchange',
            referenceId: exSaleId,
            userId: req.user?.id,
            userName: req.user?.full_name || '',
          });
        }
      } else if (diff < 0) {
        // Shop owes customer abs(diff): apply to original debt FIRST!
        const creditDue = round2(Math.abs(diff));
        debtApplied = round2(Math.min(creditDue, Math.max(0, Number(sale.remaining_balance) || 0)));
        const remAfterDebt = round2(Math.max(0, creditDue - debtApplied));
        const actualPaid = getSaleActualPaid(tx, originalSaleId, sale.paid_amount);
        const priorRef = getSalePriorActualRefunded(tx, originalSaleId);
        actualRefunded = round2(Math.min(remAfterDebt, Math.max(0, actualPaid - priorRef)));
        storedMethod = actualRefunded > 0 ? (diffMethod === 'none' ? 'cash' : diffMethod) : debtApplied > 0 ? 'debt_adjust' : 'none';

        if (debtApplied > 0) {
          const newBal = round2(Math.max(0, sale.remaining_balance - debtApplied));
          tx.prepare('UPDATE sales SET remaining_balance = ?, payment_status = ? WHERE id = ?').run(newBal, newBal === 0 ? 'paid' : 'partial', originalSaleId);
        }
        if (actualRefunded > 0) {
          if (storedMethod === 'store_credit' && !sale.customer_id) {
            throw new Error('Store credit refund requires a registered customer.');
          }
          if (storedMethod === 'cash') {
            recordCashMovement({
              type: 'refund',
              amount: actualRefunded,
              direction: 'out',
              description: `Exchange Refund Out ${returnNo} (${sale.invoice_no})`,
              referenceType: 'exchange',
              referenceId: exSaleId,
              userId: req.user?.id,
              userName: req.user?.full_name || '',
            });
          } else if (storedMethod === 'store_credit' && sale.customer_id) {
            tx.prepare('UPDATE customers SET store_credit = ROUND(store_credit + ?, 2) WHERE id = ?').run(actualRefunded, sale.customer_id);
          }
        }
      }

      const retInfo = tx
        .prepare(
          `INSERT INTO returns
           (return_no, type, original_sale_id, original_invoice_no, customer_id, party_name,
            reason, total_refund, debt_applied, actual_refunded, exchange_diff, cash_received,
            refund_method, exchange_sale_id, exchange_total, notes, idempotency_key, user_id, user_name, created_at)
           VALUES (?, 'exchange', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          returnNo,
          originalSaleId,
          sale.invoice_no,
          sale.customer_id,
          sale.customer_name,
          String(b.reason || 'Customer exchange').trim(),
          returnTotal,
          debtApplied,
          actualRefunded,
          diff,
          cashReceived,
          storedMethod,
          exSaleId,
          exchangeTotal,
          String(b.notes || '').trim(),
          idempotencyKey,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
      const returnId = Number(retInfo.lastInsertRowid);

      for (const line of retLines) {
        tx.prepare(
          `INSERT INTO return_items
           (return_id, item_type, item_id, sale_item_id, device_id, item_name, quantity, unit_price, cost_price, condition, restocked)
           VALUES (?, 'product', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(returnId, line.product_id, line.sale_item_id, line.device_id, line.product_name, line.qty, line.unit_price, line.cost_price, line.condition, line.condition === 'good' ? 1 : 0);
      }

      return {
        exchange: tx.prepare('SELECT * FROM returns WHERE id = ?').get(returnId),
        replacementSale: tx.prepare('SELECT * FROM sales WHERE id = ?').get(exSaleId),
      };
    });

    logActivity(
      req.user,
      'returns.exchange',
      'return',
      (result.exchange as { return_no: string }).return_no
    );
    res.status(201).json(result.exchange);
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_EXCHANGE') {
      res.status(409).json({ error: 'This exchange has already been processed.' });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Exchange failed' });
  }
});

// C. SUPPLIER RETURN (Purchase Return — deduct stock & FIFO, reduce supplier debt FIRST, cash-in ONLY when actually received)
operationsRouter.post('/returns/supplier', requireAuth, requirePerm('returns.manage'), (req: AuthedRequest, res) => {
  const b = req.body || {};
  const purchaseId = Number(b.original_purchase_id);
  const items = Array.isArray(b.items) ? b.items : [];
  const requestedCashReceived = Math.max(0, round2(Number(b.cash_received) || 0));
  const idempotencyKey = String(b.idempotency_key || '').trim() || null;

  if (!purchaseId || items.length === 0) {
    res.status(400).json({ error: 'Original purchase and at least one item are required.' });
    return;
  }

  try {
    const created = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare('SELECT id FROM returns WHERE idempotency_key = ?').get(idempotencyKey);
        if (dup) throw new Error('DUPLICATE_SUPPLIER_RETURN');
      }

      const purchase = tx.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId) as
        | {
            id: number;
            invoice_no: string;
            supplier_id: number | null;
            supplier_name: string;
            status: string;
            paid_amount: number;
            remaining_balance: number;
          }
        | undefined;
      if (!purchase) throw new Error('Original purchase not found.');
      if (purchase.status === 'cancelled') throw new Error('Cannot return a cancelled purchase.');

      const now = new Date().toISOString();
      const returnNo = nextDocNo('return', 'SRT');

      let totalReturnValue = 0;
      const prepared: Array<{
        purchase_item_id: number;
        item_type: 'product' | 'spare_part';
        item_id: number;
        item_name: string;
        qty: number;
        unit_cost: number;
      }> = [];

      for (const raw of items) {
        const pi = tx
          .prepare('SELECT * FROM purchase_items WHERE id = ? AND purchase_id = ?')
          .get(Number(raw.purchase_item_id), purchaseId) as
          | {
              id: number;
              item_type: 'product' | 'spare_part';
              item_id: number;
              item_name: string;
              quantity: number;
              returned_qty: number;
              unit_cost: number;
            }
          | undefined;
        if (!pi) throw new Error('Purchase line item not found.');
        const qty = round2(Number(raw.quantity) || 0);
        const maxByPurchase = round2(pi.quantity - (Number(pi.returned_qty) || 0));
        if (qty <= 0 || qty > maxByPurchase) {
          throw new Error(`Invalid supplier return qty for "${pi.item_name}". Max from invoice: ${maxByPurchase}`);
        }
        const availQty =
          pi.item_type === 'product'
            ? ((tx.prepare('SELECT quantity FROM products WHERE id = ?').get(pi.item_id) as { quantity: number } | undefined)?.quantity ?? 0)
            : ((tx.prepare('SELECT available_qty FROM spare_parts WHERE id = ?').get(pi.item_id) as { available_qty: number } | undefined)?.available_qty ?? 0);
        if (qty > availQty) {
          throw new Error(`Insufficient stock to return "${pi.item_name}" to supplier. Available: ${availQty}`);
        }
        totalReturnValue = round2(totalReturnValue + qty * pi.unit_cost);
        prepared.push({
          purchase_item_id: pi.id,
          item_type: pi.item_type,
          item_id: pi.item_id,
          item_name: pi.item_name,
          qty,
          unit_cost: pi.unit_cost,
        });
      }

      // Reduce supplier remaining_balance FIRST; record cash-in ONLY for cash actually paid back by supplier!
      const debtApplied = round2(Math.min(totalReturnValue, Math.max(0, Number(purchase.remaining_balance) || 0)));
      const maxCashRefund = round2(Math.max(0, totalReturnValue - debtApplied));
      const cashReceived = round2(Math.min(requestedCashReceived, maxCashRefund));
      const refundMethod = cashReceived > 0 ? 'cash' : debtApplied > 0 ? 'debt_adjust' : 'none';

      const retInfo = tx
        .prepare(
          `INSERT INTO returns
           (return_no, type, original_purchase_id, original_invoice_no, supplier_id, party_name,
            reason, total_refund, debt_applied, actual_refunded, exchange_diff, cash_received,
            refund_method, notes, idempotency_key, user_id, user_name, created_at)
           VALUES (?, 'purchase_return', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          returnNo,
          purchaseId,
          purchase.invoice_no,
          purchase.supplier_id,
          purchase.supplier_name,
          String(b.reason || 'Supplier return').trim(),
          totalReturnValue,
          debtApplied,
          cashReceived,
          cashReceived,
          refundMethod,
          String(b.notes || '').trim(),
          idempotencyKey,
          req.user?.id ?? null,
          req.user?.full_name || '',
          now
        );
      const returnId = Number(retInfo.lastInsertRowid);

      for (const line of prepared) {
        tx.prepare('UPDATE purchase_items SET returned_qty = ROUND(returned_qty + ?, 2) WHERE id = ?').run(
          line.qty,
          line.purchase_item_id
        );
        tx.prepare(
          `INSERT INTO return_items
           (return_id, item_type, item_id, purchase_item_id, item_name, quantity, unit_price, cost_price, condition, restocked)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'good', 0)`
        ).run(returnId, line.item_type, line.item_id, line.purchase_item_id, line.item_name, line.qty, line.unit_cost, line.unit_cost);

        // Deduct FIFO batch slice
        const batches = tx
          .prepare(
            `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = ? AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
          )
          .all(line.item_type, line.item_id) as Array<{ id: number; remaining_qty: number; unit_cost: number }>;
        const fifo = computeFifoConsumption(batches, line.qty, line.unit_cost);
        for (const slice of fifo.slices) {
          tx.prepare('UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?').run(
            slice.qty,
            slice.batch_id
          );
        }

        if (line.item_type === 'product') {
          const p = tx.prepare('SELECT quantity FROM products WHERE id = ?').get(line.item_id) as { quantity: number };
          const newQty = round2(p.quantity - line.qty);
          tx.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(newQty, now, line.item_id);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_supplier', ?, ?, ?, ?, 'supplier_return', ?, ?, ?, ?)`
          ).run(line.item_id, line.item_name, -line.qty, p.quantity, newQty, `Supplier return ${returnNo} (${purchase.invoice_no})`, returnId, req.user?.id ?? null, req.user?.full_name || '', now);
        } else {
          const sp = tx.prepare('SELECT available_qty FROM spare_parts WHERE id = ?').get(line.item_id) as { available_qty: number };
          const newQty = round2(sp.available_qty - line.qty);
          tx.prepare('UPDATE spare_parts SET available_qty = ?, updated_at = ? WHERE id = ?').run(newQty, now, line.item_id);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('spare_part', ?, ?, 'return_supplier', ?, ?, ?, ?, 'supplier_return', ?, ?, ?, ?)`
          ).run(line.item_id, line.item_name, -line.qty, sp.available_qty, newQty, `Supplier return ${returnNo} (${purchase.invoice_no})`, returnId, req.user?.id ?? null, req.user?.full_name || '', now);
        }
      }

      if (debtApplied > 0) {
        const newBal = round2(Math.max(0, purchase.remaining_balance - debtApplied));
        tx.prepare('UPDATE purchases SET remaining_balance = ?, payment_status = ? WHERE id = ?').run(
          newBal,
          newBal === 0 ? 'paid' : 'partial',
          purchaseId
        );
      }

      if (cashReceived > 0) {
        recordCashMovement({
          type: 'supplier_refund',
          amount: cashReceived,
          direction: 'in',
          description: `Supplier Refund ${returnNo} (${purchase.invoice_no} — ${purchase.supplier_name})`,
          referenceType: 'supplier_return',
          referenceId: returnId,
          userId: req.user?.id,
          userName: req.user?.full_name || '',
        });
      }

      return tx.prepare('SELECT * FROM returns WHERE id = ?').get(returnId);
    });

    logActivity(
      req.user,
      'returns.supplier',
      'return',
      (created as { return_no: string }).return_no,
      `Supplier return value: ${(created as { total_refund: number }).total_refund}`
    );
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_SUPPLIER_RETURN') {
      res.status(409).json({ error: 'This supplier return has already been processed.' });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Supplier return failed' });
  }
});
