import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, paths } from './db.ts';

export function nextDocNo(seqKey: string, prefix: string, pad = 4): string {
  const db = getDb();
  const year = new Date().getFullYear();
  const fullKey = `${seqKey}_${year}`;
  db.prepare(
    'INSERT INTO sequences (key, current_value) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET current_value = current_value + 1'
  ).run(fullKey);
  const row = db.prepare('SELECT current_value FROM sequences WHERE key = ?').get(fullKey) as {
    current_value: number;
  };
  return `${prefix}-${year}-${String(row.current_value).padStart(pad, '0')}`;
}

export function generateEan13CheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(first12[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? '0' : String(10 - mod);
}

export function isBarcodeTaken(barcode: string, excludeTable?: 'products' | 'spare_parts', excludeId?: number): boolean {
  const db = getDb();
  const code = String(barcode || '').trim();
  if (!code) return false;
  const pHit =
    excludeTable === 'products' && excludeId
      ? db.prepare('SELECT 1 FROM products WHERE barcode = ? COLLATE NOCASE AND id != ?').get(code, excludeId)
      : db.prepare('SELECT 1 FROM products WHERE barcode = ? COLLATE NOCASE').get(code);
  const spHit =
    excludeTable === 'spare_parts' && excludeId
      ? db.prepare('SELECT 1 FROM spare_parts WHERE barcode = ? COLLATE NOCASE AND id != ?').get(code, excludeId)
      : db.prepare('SELECT 1 FROM spare_parts WHERE barcode = ? COLLATE NOCASE').get(code);
  return Boolean(pHit || spHit);
}

export function generateBarcode(format: string = 'EAN13'): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let candidate = '';
    if (format === 'EAN13') {
      // Internal shop prefix 200-299 per GS1 standard
      const prefix = '200';
      const body = String(crypto.randomInt(100000000, 999999999));
      const first12 = prefix + body;
      candidate = first12 + generateEan13CheckDigit(first12);
    } else if (format === 'EAN8') {
      const first7 = '2' + String(crypto.randomInt(100000, 999999));
      let sum = 0;
      for (let i = 0; i < 7; i++) {
        sum += Number(first7[i]) * (i % 2 === 0 ? 3 : 1);
      }
      const check = (10 - (sum % 10)) % 10;
      candidate = first7 + String(check);
    } else {
      const rand = crypto.randomInt(10000000, 99999999);
      candidate = `PI${rand}`;
    }

    if (!isBarcodeTaken(candidate)) return candidate;
  }
  const fallback = `PI${Date.now()}${crypto.randomInt(10, 99)}`;
  if (!isBarcodeTaken(fallback)) return fallback;
  throw new Error('Unable to generate a unique barcode after multiple attempts.');
}

export function generateSku(prefix = 'PRD'): string {
  const db = getDb();
  for (let attempt = 0; attempt < 25; attempt++) {
    const num = crypto.randomInt(10000, 99999);
    const candidate = `${prefix}-${num}`;
    const existsP = db.prepare('SELECT 1 FROM products WHERE sku = ?').get(candidate);
    const existsS = db.prepare('SELECT 1 FROM spare_parts WHERE sku = ?').get(candidate);
    if (!existsP && !existsS) return candidate;
  }
  return `${prefix}-${Date.now()}`;
}

export function saveBase64Image(dataUrl: string, prefix = 'img'): string {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (dataUrl.startsWith('/api/uploads/')) return dataUrl;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Unsupported image format. Use PNG, JPG, or WEBP.');
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('Image exceeds 5MB size limit.');
  }
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'img';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.resolve(paths.uploadsDir, filename);
  if (!fullPath.startsWith(path.resolve(paths.uploadsDir) + path.sep)) {
    throw new Error('Invalid upload path');
  }
  fs.writeFileSync(fullPath, buffer);
  return `/api/uploads/${filename}`;
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(isoDate);
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

export function getActiveCashSessionId(): number | null {
  const db = getDb();
  const row = db
    .prepare("SELECT id FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1")
    .get() as { id: number } | undefined;
  return row ? row.id : null;
}

export function recordCashMovement(params: {
  type:
    | 'opening'
    | 'sale'
    | 'purchase'
    | 'customer_payment'
    | 'supplier_payment'
    | 'supplier_refund'
    | 'expense'
    | 'refund'
    | 'withdrawal'
    | 'addition'
    | 'repair_payment';
  amount: number;
  direction: 'in' | 'out';
  description: string;
  referenceType?: string;
  referenceId?: number;
  userId?: number;
  userName?: string;
}): void {
  const db = getDb();
  const amount = round2(params.amount);
  if (amount <= 0) return;
  const sessionId = getActiveCashSessionId();
  db.prepare(
    `INSERT INTO cash_movements
     (session_id, type, amount, direction, description, reference_type, reference_id, user_id, user_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    params.type,
    amount,
    params.direction,
    params.description,
    params.referenceType || '',
    params.referenceId ?? null,
    params.userId ?? null,
    params.userName || '',
    new Date().toISOString()
  );

  if (sessionId) {
    const delta = params.direction === 'in' ? amount : -amount;
    db.prepare(
      'UPDATE cash_sessions SET expected_cash = ROUND(expected_cash + ?, 2) WHERE id = ?'
    ).run(delta, sessionId);
  }
}

export function recomputeCustomerDebt(customerId: number): number {
  const db = getDb();
  const sales = db
    .prepare(
      "SELECT COALESCE(SUM(remaining_balance), 0) AS bal FROM sales WHERE customer_id = ? AND status != 'cancelled'"
    )
    .get(customerId) as { bal: number };
  const repairs = db
    .prepare(
      "SELECT COALESCE(SUM(remaining_balance), 0) AS bal FROM repairs WHERE customer_id = ? AND status != 'cancelled'"
    )
    .get(customerId) as { bal: number };
  return round2((sales?.bal || 0) + (repairs?.bal || 0));
}

export function recomputeSupplierDebt(supplierId: number): number {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(remaining_balance), 0) AS bal FROM purchases WHERE supplier_id = ? AND status != 'cancelled'"
    )
    .get(supplierId) as { bal: number };
  return round2(row?.bal || 0);
}
