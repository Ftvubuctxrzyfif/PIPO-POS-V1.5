import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface DataPaths {
  dataDir: string;
  dbPath: string;
  uploadsDir: string;
  backupsDir: string;
}

export function resolveDataPaths(): DataPaths {
  const custom = process.env.AR_DATA_DIR?.trim();
  const dataDir = custom
    ? path.resolve(custom)
    : path.resolve(process.cwd(), 'data');
  const uploadsDir = path.join(dataDir, 'uploads');
  const backupsDir = path.join(dataDir, 'backups');
  const dbPath = path.join(dataDir, 'ar_mobile_shop.sqlite');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });

  return { dataDir, dbPath, uploadsDir, backupsDir };
}

export const paths = resolveDataPaths();

let dbInstance: DatabaseSync | null = null;

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  store_name: 'PIPO mobilePOS',
  store_logo: '',
  store_address: '',
  store_phone: '',
  store_email: '',
  store_tax_id: '',
  store_extra_info: '',
  receipt_footer: 'Thank you for your business!',
  return_policy: 'Returns accepted within 7 days with original receipt in original condition.',
  warranty_policy: 'Warranty covers manufacturing defects or repair workmanship only. Liquid or physical damage is excluded.',
  currency: 'DZD',
  language: 'en',
  tax_enabled: false,
  tax_rate: 0,
  allow_negative_stock: false,
  default_warranty_months: 3,
  default_repair_warranty_days: 30,
  default_barcode_format: 'CODE128',
  default_label_size: '50x25',
  label_show_price: true,
  label_show_sku: true,
  label_show_name: true,
  default_paper_size: '80mm',
  printer_name: '',
  low_stock_threshold: 3,
  auto_backup_enabled: true,
  auto_backup_interval_hours: 24,
  backup_location: paths.backupsDir,
  invoice_prefix: 'INV',
  repair_prefix: 'REP',
  purchase_prefix: 'PUR',
};

interface Migration {
  version: number;
  name: string;
  sql?: string;
  run?: (db: DatabaseSync) => void;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_ar_mobile_shop_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin','manager','cashier','technician')),
        permissions_json TEXT NOT NULL DEFAULT '[]',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        last_login_at TEXT
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sequences (
        key TEXT PRIMARY KEY,
        current_value INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('product','spare_part','expense')),
        created_at TEXT NOT NULL,
        UNIQUE(name, type)
      );

      CREATE TABLE IF NOT EXISTS brands (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS suppliers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        company TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        store_credit REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
        barcode TEXT NOT NULL UNIQUE COLLATE NOCASE,
        barcode_format TEXT NOT NULL DEFAULT 'CODE128',
        name TEXT NOT NULL,
        category_id INTEGER,
        brand TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        product_type TEXT NOT NULL DEFAULT 'general' CHECK (product_type IN ('phone','accessory','general')),
        purchase_price REAL NOT NULL DEFAULT 0,
        selling_price REAL NOT NULL DEFAULT 0,
        quantity REAL NOT NULL DEFAULT 0,
        min_stock REAL NOT NULL DEFAULT 0,
        max_stock REAL NOT NULL DEFAULT 0,
        supplier_id INTEGER,
        image_url TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
        shelf_location TEXT NOT NULL DEFAULT '',
        warranty_months INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS phone_devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        imei TEXT NOT NULL UNIQUE COLLATE NOCASE,
        serial_number TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '',
        storage TEXT NOT NULL DEFAULT '',
        ram TEXT NOT NULL DEFAULT '',
        purchase_price REAL NOT NULL DEFAULT 0,
        selling_price REAL NOT NULL DEFAULT 0,
        supplier_id INTEGER,
        purchase_id INTEGER,
        sale_id INTEGER,
        customer_id INTEGER,
        warranty_months INTEGER NOT NULL DEFAULT 0,
        purchase_date TEXT NOT NULL DEFAULT '',
        sale_date TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock','sold','returned','damaged','warranty')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS spare_parts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
        barcode TEXT NOT NULL UNIQUE COLLATE NOCASE,
        barcode_format TEXT NOT NULL DEFAULT 'CODE128',
        name TEXT NOT NULL,
        category_id INTEGER,
        compatible_brand TEXT NOT NULL DEFAULT '',
        compatible_model TEXT NOT NULL DEFAULT '',
        quality TEXT NOT NULL DEFAULT 'original' CHECK (quality IN ('original','oem','compatible','refurbished','used')),
        color TEXT NOT NULL DEFAULT '',
        purchase_price REAL NOT NULL DEFAULT 0,
        selling_price REAL NOT NULL DEFAULT 0,
        available_qty REAL NOT NULL DEFAULT 0,
        reserved_qty REAL NOT NULL DEFAULT 0,
        damaged_qty REAL NOT NULL DEFAULT 0,
        min_stock REAL NOT NULL DEFAULT 0,
        supplier_id INTEGER,
        shelf_location TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS inventory_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_type TEXT NOT NULL CHECK (item_type IN ('product','spare_part')),
        item_id INTEGER NOT NULL,
        item_name TEXT NOT NULL,
        movement_type TEXT NOT NULL,
        quantity_change REAL NOT NULL,
        previous_qty REAL NOT NULL,
        new_qty REAL NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        reference_type TEXT NOT NULL DEFAULT '',
        reference_id INTEGER,
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_no TEXT NOT NULL UNIQUE,
        customer_id INTEGER,
        customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
        customer_phone TEXT NOT NULL DEFAULT '',
        subtotal REAL NOT NULL DEFAULT 0,
        item_discount_total REAL NOT NULL DEFAULT 0,
        sale_discount REAL NOT NULL DEFAULT 0,
        tax_rate REAL NOT NULL DEFAULT 0,
        tax_amount REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL DEFAULT 0,
        paid_amount REAL NOT NULL DEFAULT 0,
        remaining_balance REAL NOT NULL DEFAULT 0,
        payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid','partial','credit','cancelled','refunded')),
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','cancelled','returned','partially_returned')),
        notes TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        cashier_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        device_id INTEGER,
        imei TEXT NOT NULL DEFAULT '',
        sku TEXT NOT NULL DEFAULT '',
        barcode TEXT NOT NULL DEFAULT '',
        product_name TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit_price REAL NOT NULL,
        cost_price REAL NOT NULL DEFAULT 0,
        discount REAL NOT NULL DEFAULT 0,
        tax_amount REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL,
        warranty_months INTEGER NOT NULL DEFAULT 0,
        returned_qty REAL NOT NULL DEFAULT 0,
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_no TEXT NOT NULL UNIQUE,
        supplier_id INTEGER,
        supplier_name TEXT NOT NULL DEFAULT '',
        subtotal REAL NOT NULL DEFAULT 0,
        discount REAL NOT NULL DEFAULT 0,
        tax_rate REAL NOT NULL DEFAULT 0,
        tax_amount REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL DEFAULT 0,
        paid_amount REAL NOT NULL DEFAULT 0,
        remaining_balance REAL NOT NULL DEFAULT 0,
        payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid','partial','credit')),
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','returned','cancelled')),
        payment_method TEXT NOT NULL DEFAULT 'cash',
        notes TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        purchase_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS purchase_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        purchase_id INTEGER NOT NULL,
        item_type TEXT NOT NULL CHECK (item_type IN ('product','spare_part')),
        item_id INTEGER NOT NULL,
        sku TEXT NOT NULL DEFAULT '',
        barcode TEXT NOT NULL DEFAULT '',
        item_name TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit_cost REAL NOT NULL,
        total REAL NOT NULL,
        imei_list_json TEXT NOT NULL DEFAULT '[]',
        FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS repairs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_no TEXT NOT NULL UNIQUE,
        customer_id INTEGER,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        brand TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        imei TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '',
        device_condition TEXT NOT NULL DEFAULT '',
        accessories_received TEXT NOT NULL DEFAULT '',
        visible_damage TEXT NOT NULL DEFAULT '',
        reported_problem TEXT NOT NULL DEFAULT '',
        diagnosis TEXT NOT NULL DEFAULT '',
        repair_description TEXT NOT NULL DEFAULT '',
        internal_notes TEXT NOT NULL DEFAULT '',
        customer_notes TEXT NOT NULL DEFAULT '',
        photos_json TEXT NOT NULL DEFAULT '[]',
        technician_id INTEGER,
        technician_name TEXT NOT NULL DEFAULT '',
        labor_cost REAL NOT NULL DEFAULT 0,
        parts_cost REAL NOT NULL DEFAULT 0,
        parts_charge REAL NOT NULL DEFAULT 0,
        total_price REAL NOT NULL DEFAULT 0,
        paid_amount REAL NOT NULL DEFAULT 0,
        remaining_balance REAL NOT NULL DEFAULT 0,
        payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('paid','partial','unpaid')),
        status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','waiting_diagnosis','diagnosed','waiting_approval','waiting_parts','in_progress','ready','delivered','cancelled')),
        estimated_date TEXT NOT NULL DEFAULT '',
        completed_date TEXT NOT NULL DEFAULT '',
        delivered_date TEXT NOT NULL DEFAULT '',
        warranty_days INTEGER NOT NULL DEFAULT 0,
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
        FOREIGN KEY (technician_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS repair_parts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        repair_id INTEGER NOT NULL,
        spare_part_id INTEGER NOT NULL,
        part_name TEXT NOT NULL,
        sku TEXT NOT NULL DEFAULT '',
        barcode TEXT NOT NULL DEFAULT '',
        quality TEXT NOT NULL DEFAULT '',
        quantity REAL NOT NULL,
        unit_cost REAL NOT NULL,
        unit_price REAL NOT NULL,
        state TEXT NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','consumed','released')),
        reserved_at TEXT NOT NULL,
        consumed_at TEXT,
        released_at TEXT,
        FOREIGN KEY (repair_id) REFERENCES repairs(id) ON DELETE CASCADE,
        FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id)
      );

      CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_no TEXT NOT NULL UNIQUE,
        party_type TEXT NOT NULL CHECK (party_type IN ('customer','supplier')),
        party_id INTEGER,
        party_name TEXT NOT NULL DEFAULT '',
        reference_type TEXT NOT NULL CHECK (reference_type IN ('sale','purchase','repair','debt')),
        reference_id INTEGER,
        reference_no TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL,
        method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','card','transfer','store_credit','other')),
        split_group TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        idempotency_key TEXT UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS warranties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        warranty_no TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL CHECK (type IN ('product','repair')),
        source_type TEXT NOT NULL CHECK (source_type IN ('sale','repair')),
        source_id INTEGER NOT NULL,
        source_no TEXT NOT NULL,
        customer_id INTEGER,
        customer_name TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        item_name TEXT NOT NULL,
        imei TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        duration_days INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','claimed','void')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS warranty_claims (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        warranty_id INTEGER NOT NULL,
        claim_no TEXT NOT NULL UNIQUE,
        issue_description TEXT NOT NULL,
        resolution TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','rejected')),
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        FOREIGN KEY (warranty_id) REFERENCES warranties(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        return_no TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL CHECK (type IN ('sale_return','exchange','purchase_return')),
        original_sale_id INTEGER,
        original_invoice_no TEXT NOT NULL DEFAULT '',
        original_purchase_id INTEGER,
        customer_id INTEGER,
        supplier_id INTEGER,
        party_name TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        total_refund REAL NOT NULL DEFAULT 0,
        refund_method TEXT NOT NULL DEFAULT 'cash' CHECK (refund_method IN ('cash','card','store_credit','debt_adjust')),
        exchange_sale_id INTEGER,
        exchange_total REAL NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS return_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        return_id INTEGER NOT NULL,
        item_type TEXT NOT NULL CHECK (item_type IN ('product','spare_part')),
        item_id INTEGER NOT NULL,
        sale_item_id INTEGER,
        device_id INTEGER,
        item_name TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit_price REAL NOT NULL,
        cost_price REAL NOT NULL DEFAULT 0,
        condition TEXT NOT NULL CHECK (condition IN ('good','damaged')),
        restocked INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS cash_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_no TEXT NOT NULL UNIQUE,
        opened_by INTEGER,
        opened_by_name TEXT NOT NULL DEFAULT '',
        closed_by INTEGER,
        closed_by_name TEXT NOT NULL DEFAULT '',
        opening_balance REAL NOT NULL DEFAULT 0,
        expected_cash REAL NOT NULL DEFAULT 0,
        actual_cash REAL,
        variance REAL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
        notes TEXT NOT NULL DEFAULT '',
        opened_at TEXT NOT NULL,
        closed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS cash_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER,
        type TEXT NOT NULL CHECK (type IN ('opening','sale','purchase','customer_payment','supplier_payment','expense','refund','withdrawal','addition','repair_payment')),
        amount REAL NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('in','out')),
        description TEXT NOT NULL DEFAULT '',
        reference_type TEXT NOT NULL DEFAULT '',
        reference_id INTEGER,
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES cash_sessions(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        expense_no TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        expense_date TEXT NOT NULL,
        responsible_name TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        receipt_url TEXT NOT NULL DEFAULT '',
        user_id INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        user_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL DEFAULT '',
        entity_id TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS backups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL UNIQUE,
        file_path TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        type TEXT NOT NULL CHECK (type IN ('manual','auto','pre_reset','pre_restore')),
        includes_uploads INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
      CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
      CREATE INDEX IF NOT EXISTS idx_spare_parts_barcode ON spare_parts(barcode);
      CREATE INDEX IF NOT EXISTS idx_spare_parts_sku ON spare_parts(sku);
      CREATE INDEX IF NOT EXISTS idx_phone_devices_imei ON phone_devices(imei);
      CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
      CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(customer_id);
      CREATE INDEX IF NOT EXISTS idx_repairs_status ON repairs(status);
      CREATE INDEX IF NOT EXISTS idx_repairs_imei ON repairs(imei);
      CREATE INDEX IF NOT EXISTS idx_repairs_phone ON repairs(customer_phone);
      CREATE INDEX IF NOT EXISTS idx_movements_item ON inventory_movements(item_type, item_id);
      CREATE INDEX IF NOT EXISTS idx_payments_party ON payments(party_type, party_id);
      CREATE INDEX IF NOT EXISTS idx_warranties_end ON warranties(end_date);
      CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
      CREATE INDEX IF NOT EXISTS idx_cash_movements_session ON cash_movements(session_id);
    `,
  },
  {
    version: 2,
    name: 'default_product_and_spare_part_categories',
    sql: `
      INSERT OR IGNORE INTO categories (name, type, created_at) VALUES
        ('Smartphones', 'product', datetime('now')),
        ('Feature Phones', 'product', datetime('now')),
        ('Chargers & Cables', 'product', datetime('now')),
        ('Cases & Protectors', 'product', datetime('now')),
        ('Headphones & Audio', 'product', datetime('now')),
        ('Batteries', 'product', datetime('now')),
        ('Accessories', 'product', datetime('now')),
        ('Other', 'product', datetime('now')),
        ('Screens & Displays', 'spare_part', datetime('now')),
        ('Batteries', 'spare_part', datetime('now')),
        ('Charging Ports', 'spare_part', datetime('now')),
        ('Cameras', 'spare_part', datetime('now')),
        ('Speakers & Mics', 'spare_part', datetime('now')),
        ('Motherboards & ICs', 'spare_part', datetime('now')),
        ('Frames & Back Glass', 'spare_part', datetime('now')),
        ('Flex Cables', 'spare_part', datetime('now')),
        ('Other', 'spare_part', datetime('now'));
    `,
  },
  {
    version: 3,
    name: 'pipo_mobilepos_upgrade_v3',
    run: (db: DatabaseSync) => {
      const now = new Date().toISOString();

      // Helper to check if column exists
      const hasCol = (table: string, col: string): boolean => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
        return cols.some((c) => c.name === col);
      };

      // 1. Phone spec columns on products (context-aware, empty for non-phones)
      if (!hasCol('products', 'ram')) {
        db.exec("ALTER TABLE products ADD COLUMN ram TEXT NOT NULL DEFAULT '';");
      }
      if (!hasCol('products', 'storage')) {
        db.exec("ALTER TABLE products ADD COLUMN storage TEXT NOT NULL DEFAULT '';");
      }
      if (!hasCol('products', 'color')) {
        db.exec("ALTER TABLE products ADD COLUMN color TEXT NOT NULL DEFAULT '';");
      }

      // 2. Link expenses -> failed repair (single financial record rule)
      if (!hasCol('expenses', 'repair_id')) {
        db.exec('ALTER TABLE expenses ADD COLUMN repair_id INTEGER REFERENCES repairs(id) ON DELETE SET NULL;');
      }

      // 3. Rebuild categories table safely to allow type = 'accessory'
      const catSqlRow = db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='categories'")
        .get() as { sql?: string } | undefined;
      if (catSqlRow?.sql && !catSqlRow.sql.includes("'accessory'")) {
        db.exec(`
          CREATE TABLE categories_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK (type IN ('product','spare_part','expense','accessory')),
            created_at TEXT NOT NULL,
            UNIQUE(name, type)
          );
          INSERT INTO categories_new (id, name, type, created_at)
            SELECT id, name, type, created_at FROM categories;
          DROP TABLE categories;
          ALTER TABLE categories_new RENAME TO categories;
        `);
      }

      // 4. Rebuild repairs table safely to allow status = 'failed'
      const repSqlRow = db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='repairs'")
        .get() as { sql?: string } | undefined;
      if (repSqlRow?.sql && !repSqlRow.sql.includes("'failed'")) {
        db.exec(`
          CREATE TABLE repairs_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_no TEXT NOT NULL UNIQUE,
            customer_id INTEGER,
            customer_name TEXT NOT NULL,
            customer_phone TEXT NOT NULL DEFAULT '',
            customer_address TEXT NOT NULL DEFAULT '',
            brand TEXT NOT NULL DEFAULT '',
            model TEXT NOT NULL DEFAULT '',
            imei TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '',
            device_condition TEXT NOT NULL DEFAULT '',
            accessories_received TEXT NOT NULL DEFAULT '',
            visible_damage TEXT NOT NULL DEFAULT '',
            reported_problem TEXT NOT NULL DEFAULT '',
            diagnosis TEXT NOT NULL DEFAULT '',
            repair_description TEXT NOT NULL DEFAULT '',
            internal_notes TEXT NOT NULL DEFAULT '',
            customer_notes TEXT NOT NULL DEFAULT '',
            photos_json TEXT NOT NULL DEFAULT '[]',
            technician_id INTEGER,
            technician_name TEXT NOT NULL DEFAULT '',
            labor_cost REAL NOT NULL DEFAULT 0,
            parts_cost REAL NOT NULL DEFAULT 0,
            parts_charge REAL NOT NULL DEFAULT 0,
            total_price REAL NOT NULL DEFAULT 0,
            paid_amount REAL NOT NULL DEFAULT 0,
            remaining_balance REAL NOT NULL DEFAULT 0,
            payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('paid','partial','unpaid')),
            status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','waiting_diagnosis','diagnosed','waiting_approval','waiting_parts','in_progress','ready','delivered','cancelled','failed')),
            estimated_date TEXT NOT NULL DEFAULT '',
            completed_date TEXT NOT NULL DEFAULT '',
            delivered_date TEXT NOT NULL DEFAULT '',
            warranty_days INTEGER NOT NULL DEFAULT 0,
            user_id INTEGER,
            user_name TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
            FOREIGN KEY (technician_id) REFERENCES users(id) ON DELETE SET NULL
          );
          INSERT INTO repairs_new SELECT * FROM repairs;
          DROP TABLE repairs;
          ALTER TABLE repairs_new RENAME TO repairs;
          CREATE INDEX IF NOT EXISTS idx_repairs_status ON repairs(status);
          CREATE INDEX IF NOT EXISTS idx_repairs_imei ON repairs(imei);
          CREATE INDEX IF NOT EXISTS idx_repairs_phone ON repairs(customer_phone);
        `);
      }

      // 5. FIFO stock batches & sale consumptions & opening stock dedupe guard
      db.exec(`
        CREATE TABLE IF NOT EXISTS stock_batches (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          item_type TEXT NOT NULL CHECK (item_type IN ('product','spare_part')),
          item_id INTEGER NOT NULL,
          source_type TEXT NOT NULL CHECK (source_type IN ('purchase','opening_stock','adjustment','return','legacy')),
          source_id INTEGER,
          unit_cost REAL NOT NULL DEFAULT 0,
          received_qty REAL NOT NULL,
          remaining_qty REAL NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_stock_batches_lookup ON stock_batches(item_type, item_id, remaining_qty, created_at, id);

        CREATE TABLE IF NOT EXISTS sale_item_batch_consumptions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sale_item_id INTEGER NOT NULL,
          batch_id INTEGER NOT NULL,
          qty REAL NOT NULL,
          unit_cost REAL NOT NULL,
          FOREIGN KEY (sale_item_id) REFERENCES sale_items(id) ON DELETE CASCADE,
          FOREIGN KEY (batch_id) REFERENCES stock_batches(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_sibc_sale_item ON sale_item_batch_consumptions(sale_item_id);

        CREATE TABLE IF NOT EXISTS opening_stock_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          idempotency_key TEXT UNIQUE,
          item_type TEXT NOT NULL CHECK (item_type IN ('product','spare_part')),
          item_id INTEGER NOT NULL,
          quantity REAL NOT NULL,
          unit_cost REAL NOT NULL DEFAULT 0,
          user_id INTEGER,
          user_name TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);

      // 6. Seed legacy stock batches for any existing items with quantity > 0
      const existingProducts = db
        .prepare('SELECT id, quantity, purchase_price, created_at FROM products WHERE quantity > 0')
        .all() as Array<{ id: number; quantity: number; purchase_price: number; created_at: string }>;
      const hasBatch = db.prepare('SELECT 1 FROM stock_batches WHERE item_type = ? AND item_id = ? LIMIT 1');
      const insertBatch = db.prepare(
        `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, unit_cost, received_qty, remaining_qty, created_at)
         VALUES (?, ?, 'legacy', NULL, ?, ?, ?, ?)`
      );
      for (const p of existingProducts) {
        if (!hasBatch.get('product', p.id)) {
          insertBatch.run('product', p.id, p.purchase_price || 0, p.quantity, p.quantity, p.created_at || now);
        }
      }
      const existingParts = db
        .prepare('SELECT id, available_qty, reserved_qty, purchase_price, created_at FROM spare_parts WHERE (available_qty + reserved_qty) > 0')
        .all() as Array<{ id: number; available_qty: number; reserved_qty: number; purchase_price: number; created_at: string }>;
      for (const sp of existingParts) {
        const qty = (sp.available_qty || 0) + (sp.reserved_qty || 0);
        if (qty > 0 && !hasBatch.get('spare_part', sp.id)) {
          insertBatch.run('spare_part', sp.id, sp.purchase_price || 0, qty, qty, sp.created_at || now);
        }
      }

      // 7. Seed EXACTLY the 12 specified accessory categories
      const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name, type, created_at) VALUES (?, ?, ?)');
      const accessoryCats = [
        'Phone Cases',
        'Screen Protectors',
        'Chargers',
        'USB-C Cables',
        'Lightning Cables',
        'Micro-USB Cables',
        'Wireless Chargers',
        'Car Chargers',
        'Power Banks',
        'Earphones',
        'Wired Headphones',
        'Wireless Earbuds',
      ];
      for (const c of accessoryCats) {
        insertCat.run(c, 'accessory', now);
      }

      // 8. Ensure spare part categories for icon mapping exist
      const extraSpareCats = [
        'Screens & Displays',
        'Batteries',
        'Charging Ports',
        'Charging Flex',
        'Power Buttons',
        'Volume Buttons',
        'Cameras',
        'Speakers',
        'Earpieces',
        'Microphones',
        'Motherboards & ICs',
        'SIM Trays',
        'Back Covers',
        'Frames & Back Glass',
        'Fingerprint Sensors',
        'Flex Cables',
        'Other',
      ];
      for (const c of extraSpareCats) {
        insertCat.run(c, 'spare_part', now);
      }

      // 9. Ensure Repair Loss expense category exists
      insertCat.run('Repair Loss', 'expense', now);

      // 10. Seed centralized phone brands (popular in Algeria & worldwide)
      const insertBrand = db.prepare('INSERT OR IGNORE INTO brands (name, created_at) VALUES (?, ?)');
      const brandNames = [
        'Samsung', 'Apple', 'Xiaomi', 'Redmi', 'POCO', 'Huawei', 'Honor', 'OPPO', 'Realme',
        'Vivo', 'OnePlus', 'Motorola', 'Nokia', 'Tecno', 'Infinix', 'itel', 'Google Pixel',
        'Sony', 'Nothing', 'Lenovo', 'ZTE', 'TCL', 'Asus', 'Meizu', 'Blackview', 'Ulefone',
        'Doogee', 'Condor', 'Iris', 'Alcatel', 'Wiko', 'Other',
      ];
      for (const b of brandNames) {
        insertBrand.run(b, now);
      }

      // 11. Update store_name default to PIPO mobilePOS only if still unchanged from AR Mobile Shop
      db.prepare(
        "UPDATE settings SET value_json = ?, updated_at = ? WHERE key = 'store_name' AND value_json = ?"
      ).run(JSON.stringify('PIPO mobilePOS'), now, JSON.stringify('AR Mobile Shop'));

      // 12. Check for existing cross-table duplicate barcodes before installing DB-level uniqueness triggers
      const crossDupes = db
        .prepare(
          `SELECT p.barcode FROM products p
           JOIN spare_parts sp ON sp.barcode = p.barcode COLLATE NOCASE`
        )
        .all() as Array<{ barcode: string }>;
      if (crossDupes.length === 0) {
        db.exec(`
          CREATE TRIGGER IF NOT EXISTS trg_products_barcode_global_ins
          BEFORE INSERT ON products
          WHEN EXISTS (SELECT 1 FROM spare_parts WHERE barcode = NEW.barcode COLLATE NOCASE)
          BEGIN
            SELECT RAISE(ABORT, 'Duplicate barcode: already assigned to a spare part.');
          END;

          CREATE TRIGGER IF NOT EXISTS trg_products_barcode_global_upd
          BEFORE UPDATE OF barcode ON products
          WHEN EXISTS (SELECT 1 FROM spare_parts WHERE barcode = NEW.barcode COLLATE NOCASE)
          BEGIN
            SELECT RAISE(ABORT, 'Duplicate barcode: already assigned to a spare part.');
          END;

          CREATE TRIGGER IF NOT EXISTS trg_spare_parts_barcode_global_ins
          BEFORE INSERT ON spare_parts
          WHEN EXISTS (SELECT 1 FROM products WHERE barcode = NEW.barcode COLLATE NOCASE)
          BEGIN
            SELECT RAISE(ABORT, 'Duplicate barcode: already assigned to a product.');
          END;

          CREATE TRIGGER IF NOT EXISTS trg_spare_parts_barcode_global_upd
          BEFORE UPDATE OF barcode ON spare_parts
          WHEN EXISTS (SELECT 1 FROM products WHERE barcode = NEW.barcode COLLATE NOCASE)
          BEGIN
            SELECT RAISE(ABORT, 'Duplicate barcode: already assigned to a product.');
          END;
        `);
      } else {
        console.warn(
          '[PIPO mobilePOS] Detected cross-table duplicate barcodes during migration v3 (preserved without alteration):',
          crossDupes.map((d) => d.barcode)
        );
      }
    },
  },
  {
    version: 4,
    name: 'pipo_mobilepos_v1_2',
    run: (db: DatabaseSync) => {
      const hasCol = (table: string, col: string): boolean => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
        return cols.some((c) => c.name === col);
      };

      // 1. Optional IMEI2 on phone_devices (preserves all existing IMEI1 records untouched)
      if (!hasCol('phone_devices', 'imei2')) {
        db.exec("ALTER TABLE phone_devices ADD COLUMN imei2 TEXT NOT NULL DEFAULT '';");
      }
      db.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_phone_devices_imei2 ON phone_devices(imei2) WHERE imei2 != '';"
      );

      // 2. Track returned quantity on purchase_items for Supplier Returns
      if (!hasCol('purchase_items', 'returned_qty')) {
        db.exec('ALTER TABLE purchase_items ADD COLUMN returned_qty REAL NOT NULL DEFAULT 0;');
      }

      // 3. Track purchase_item_id on return_items for Supplier Returns
      if (!hasCol('return_items', 'purchase_item_id')) {
        db.exec('ALTER TABLE return_items ADD COLUMN purchase_item_id INTEGER;');
      }

      // 4. Idempotency guard on expenses (for standalone 2-field Repair Losses)
      if (!hasCol('expenses', 'idempotency_key')) {
        db.exec('ALTER TABLE expenses ADD COLUMN idempotency_key TEXT;');
      }
      db.exec(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_idempotency ON expenses(idempotency_key) WHERE idempotency_key IS NOT NULL;'
      );

      // 5. Rebuild returns table safely to allow refund_method IN ('cash','card','transfer','store_credit','debt_adjust','none')
      //    and add financial breakdown + idempotency_key columns
      const retSqlRow = db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='returns'")
        .get() as { sql?: string } | undefined;
      if (retSqlRow?.sql && (!retSqlRow.sql.includes("'transfer'") || !hasCol('returns', 'debt_applied'))) {
        const existingCols = (db.prepare('PRAGMA table_info(returns)').all() as Array<{ name: string }>).map(
          (c) => c.name
        );
        const colExpr = (name: string, fallback: string) => (existingCols.includes(name) ? name : fallback);
        db.exec(`
          CREATE TABLE returns_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            return_no TEXT NOT NULL UNIQUE,
            type TEXT NOT NULL CHECK (type IN ('sale_return','exchange','purchase_return')),
            original_sale_id INTEGER,
            original_invoice_no TEXT NOT NULL DEFAULT '',
            original_purchase_id INTEGER,
            customer_id INTEGER,
            supplier_id INTEGER,
            party_name TEXT NOT NULL DEFAULT '',
            reason TEXT NOT NULL DEFAULT '',
            total_refund REAL NOT NULL DEFAULT 0,
            debt_applied REAL NOT NULL DEFAULT 0,
            actual_refunded REAL NOT NULL DEFAULT 0,
            exchange_diff REAL NOT NULL DEFAULT 0,
            cash_received REAL NOT NULL DEFAULT 0,
            refund_method TEXT NOT NULL DEFAULT 'cash' CHECK (refund_method IN ('cash','card','transfer','store_credit','debt_adjust','none')),
            exchange_sale_id INTEGER,
            exchange_total REAL NOT NULL DEFAULT 0,
            notes TEXT NOT NULL DEFAULT '',
            idempotency_key TEXT,
            user_id INTEGER,
            user_name TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
          );
          INSERT INTO returns_new (
            id, return_no, type, original_sale_id, original_invoice_no, original_purchase_id,
            customer_id, supplier_id, party_name, reason, total_refund, debt_applied, actual_refunded,
            exchange_diff, cash_received, refund_method, exchange_sale_id, exchange_total,
            notes, idempotency_key, user_id, user_name, created_at
          )
          SELECT
            id, return_no, type, original_sale_id, original_invoice_no, original_purchase_id,
            customer_id, supplier_id, party_name, reason, total_refund,
            ${colExpr('debt_applied', '0')},
            ${colExpr('actual_refunded', 'total_refund')},
            ${colExpr('exchange_diff', '0')},
            ${colExpr('cash_received', '0')},
            refund_method, exchange_sale_id, exchange_total, notes,
            ${colExpr('idempotency_key', 'NULL')},
            user_id, user_name, created_at
          FROM returns;
          DROP TABLE returns;
          ALTER TABLE returns_new RENAME TO returns;
        `);
      }
      db.exec(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_idempotency ON returns(idempotency_key) WHERE idempotency_key IS NOT NULL;'
      );

      // 6. Rebuild cash_movements safely to allow type = 'supplier_refund'
      const cmSqlRow = db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='cash_movements'")
        .get() as { sql?: string } | undefined;
      if (cmSqlRow?.sql && !cmSqlRow.sql.includes("'supplier_refund'")) {
        db.exec(`
          CREATE TABLE cash_movements_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            type TEXT NOT NULL CHECK (type IN ('opening','sale','purchase','customer_payment','supplier_payment','supplier_refund','expense','refund','withdrawal','addition','repair_payment')),
            amount REAL NOT NULL,
            direction TEXT NOT NULL CHECK (direction IN ('in','out')),
            description TEXT NOT NULL DEFAULT '',
            reference_type TEXT NOT NULL DEFAULT '',
            reference_id INTEGER,
            user_id INTEGER,
            user_name TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (session_id) REFERENCES cash_sessions(id) ON DELETE SET NULL
          );
          INSERT INTO cash_movements_new (
            id, session_id, type, amount, direction, description, reference_type, reference_id, user_id, user_name, created_at
          )
          SELECT
            id, session_id, type, amount, direction, description, reference_type, reference_id, user_id, user_name, created_at
          FROM cash_movements;
          DROP TABLE cash_movements;
          ALTER TABLE cash_movements_new RENAME TO cash_movements;
          CREATE INDEX IF NOT EXISTS idx_cash_movements_session ON cash_movements(session_id);
        `);
      }
    },
  },
];

function applyMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (r) => r.version
    )
  );

  for (const m of MIGRATIONS) {
    if (!applied.has(m.version)) {
      // Table rebuilds in SQLite require foreign_keys OFF outside the transaction
      const needsFkOff = m.version === 3 || m.version === 4;
      if (needsFkOff) db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('BEGIN IMMEDIATE;');
      try {
        if (m.sql) db.exec(m.sql);
        if (m.run) m.run(db);
        db.prepare(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
        ).run(m.version, m.name, new Date().toISOString());
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      } finally {
        if (needsFkOff) db.exec('PRAGMA foreign_keys = ON;');
      }
    }
  }
}

function seedDefaultSettings(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)'
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(k, JSON.stringify(v), now);
  }

  // Default expense categories only (zero fake business data)
  const insertCat = db.prepare(
    'INSERT OR IGNORE INTO categories (name, type, created_at) VALUES (?, ?, ?)'
  );
  const expenseCats = ['Rent', 'Electricity', 'Internet', 'Salaries', 'Supplies', 'Transport', 'Maintenance', 'Other'];
  for (const c of expenseCats) {
    insertCat.run(c, 'expense', now);
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const db = new DatabaseSync(paths.dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');
  applyMigrations(db);
  seedDefaultSettings(db);
  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore checkpoint error on shutdown
    }
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
  }
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function getAllSettings(): Record<string, unknown> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value_json FROM settings').all() as Array<{
    key: string;
    value_json: string;
  }>;
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      out[row.key] = JSON.parse(row.value_json);
    } catch {
      out[row.key] = row.value_json;
    }
  }
  return out;
}

export function setSetting(key: string, value: unknown): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

/**
 * Safe online SQLite backup using VACUUM INTO (handles WAL/SHM cleanly without corrupting active DB).
 */
export function createBackup(options: {
  type: 'manual' | 'auto' | 'pre_reset' | 'pre_restore';
  createdBy: string;
  notes?: string;
}): {
  id: number;
  filename: string;
  file_path: string;
  size_bytes: number;
  type: string;
  created_at: string;
} {
  const db = getDb();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `ar-backup-${options.type}-${stamp}.sqlite`;
  const targetDir = paths.backupsDir;
  fs.mkdirSync(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, filename);

  // Escape single quotes for VACUUM INTO literal
  const escapedPath = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escapedPath}';`);

  // Snapshot uploads folder alongside backup if files exist
  const uploadsBackupDir = path.join(targetDir, `${filename}.uploads`);
  let includesUploads = 0;
  if (fs.existsSync(paths.uploadsDir) && fs.readdirSync(paths.uploadsDir).length > 0) {
    fs.cpSync(paths.uploadsDir, uploadsBackupDir, { recursive: true, force: true });
    includesUploads = 1;
  }

  const stat = fs.statSync(targetPath);
  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO backups (filename, file_path, size_bytes, type, includes_uploads, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      filename,
      targetPath,
      stat.size,
      options.type,
      includesUploads,
      options.notes || '',
      options.createdBy,
      now
    );

  return {
    id: Number(info.lastInsertRowid),
    filename,
    file_path: targetPath,
    size_bytes: stat.size,
    type: options.type,
    created_at: now,
  };
}

export function restoreFromBackup(backupId: number, performedBy: string): void {
  const db = getDb();
  const row = db.prepare('SELECT * FROM backups WHERE id = ?').get(backupId) as
    | { id: number; filename: string; file_path: string; includes_uploads: number }
    | undefined;
  if (!row) {
    throw new Error('Backup record not found');
  }

  // Path confinement check
  const resolved = path.resolve(row.file_path);
  const allowedBase = path.resolve(paths.backupsDir) + path.sep;
  if (!resolved.startsWith(allowedBase) || !fs.existsSync(resolved)) {
    throw new Error('Backup file is missing or outside the allowed backup directory');
  }

  // Validate backup SQLite integrity before restoring
  const testDb = new DatabaseSync(resolved, { readOnly: true });
  try {
    const check = testDb.prepare('PRAGMA integrity_check;').get() as { integrity_check?: string };
    if (check?.integrity_check !== 'ok') {
      throw new Error('Backup file failed SQLite integrity check');
    }
    const tables = testDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
      .get();
    if (!tables) {
      throw new Error('Backup file is not a valid AR Mobile Shop database');
    }
  } finally {
    testDb.close();
  }

  // Take a safety backup before overwriting
  createBackup({
    type: 'pre_restore',
    createdBy: performedBy,
    notes: `Automatic safety backup before restoring ${row.filename}`,
  });

  // Close current DB and swap safely
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const p = paths.dbPath + suffix;
    if (fs.existsSync(p) && suffix !== '') {
      fs.unlinkSync(p);
    }
  }
  fs.copyFileSync(resolved, paths.dbPath);

  // Restore uploads if snapshot exists
  const uploadsBackupDir = path.join(paths.backupsDir, `${row.filename}.uploads`);
  if (row.includes_uploads && fs.existsSync(uploadsBackupDir)) {
    fs.cpSync(uploadsBackupDir, paths.uploadsDir, { recursive: true, force: true });
  }

  // Re-open and run any pending migrations
  getDb();
}
