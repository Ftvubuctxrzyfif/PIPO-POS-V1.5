// server.ts
import express from "express";
import fs4 from "node:fs";
import path4 from "node:path";
import { fileURLToPath } from "node:url";

// server/db.ts
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
function resolveDataPaths() {
  const custom = process.env.AR_DATA_DIR?.trim();
  const dataDir = custom ? path.resolve(custom) : path.resolve(process.cwd(), "data");
  const uploadsDir = path.join(dataDir, "uploads");
  const backupsDir = path.join(dataDir, "backups");
  const dbPath = path.join(dataDir, "ar_mobile_shop.sqlite");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });
  return { dataDir, dbPath, uploadsDir, backupsDir };
}
var paths = resolveDataPaths();
var dbInstance = null;
var DEFAULT_SETTINGS = {
  store_name: "PIPO mobilePOS",
  store_logo: "",
  store_address: "",
  store_phone: "",
  store_email: "",
  store_tax_id: "",
  store_extra_info: "",
  receipt_footer: "Thank you for your business!",
  return_policy: "Returns accepted within 7 days with original receipt in original condition.",
  warranty_policy: "Warranty covers manufacturing defects or repair workmanship only. Liquid or physical damage is excluded.",
  currency: "DZD",
  language: "en",
  tax_enabled: false,
  tax_rate: 0,
  allow_negative_stock: false,
  default_warranty_months: 3,
  default_repair_warranty_days: 30,
  default_barcode_format: "CODE128",
  default_label_size: "50x25",
  label_show_price: true,
  label_show_sku: true,
  label_show_name: true,
  default_paper_size: "80mm",
  printer_name: "",
  low_stock_threshold: 3,
  auto_backup_enabled: true,
  auto_backup_interval_hours: 24,
  backup_location: paths.backupsDir,
  invoice_prefix: "INV",
  repair_prefix: "REP",
  purchase_prefix: "PUR"
};
var MIGRATIONS = [
  {
    version: 1,
    name: "initial_ar_mobile_shop_schema",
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
    `
  },
  {
    version: 2,
    name: "default_product_and_spare_part_categories",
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
    `
  },
  {
    version: 3,
    name: "pipo_mobilepos_upgrade_v3",
    run: (db) => {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const hasCol = (table, col) => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all();
        return cols.some((c) => c.name === col);
      };
      if (!hasCol("products", "ram")) {
        db.exec("ALTER TABLE products ADD COLUMN ram TEXT NOT NULL DEFAULT '';");
      }
      if (!hasCol("products", "storage")) {
        db.exec("ALTER TABLE products ADD COLUMN storage TEXT NOT NULL DEFAULT '';");
      }
      if (!hasCol("products", "color")) {
        db.exec("ALTER TABLE products ADD COLUMN color TEXT NOT NULL DEFAULT '';");
      }
      if (!hasCol("expenses", "repair_id")) {
        db.exec("ALTER TABLE expenses ADD COLUMN repair_id INTEGER REFERENCES repairs(id) ON DELETE SET NULL;");
      }
      const catSqlRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='categories'").get();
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
      const repSqlRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='repairs'").get();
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
      const existingProducts = db.prepare("SELECT id, quantity, purchase_price, created_at FROM products WHERE quantity > 0").all();
      const hasBatch = db.prepare("SELECT 1 FROM stock_batches WHERE item_type = ? AND item_id = ? LIMIT 1");
      const insertBatch = db.prepare(
        `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, unit_cost, received_qty, remaining_qty, created_at)
         VALUES (?, ?, 'legacy', NULL, ?, ?, ?, ?)`
      );
      for (const p of existingProducts) {
        if (!hasBatch.get("product", p.id)) {
          insertBatch.run("product", p.id, p.purchase_price || 0, p.quantity, p.quantity, p.created_at || now);
        }
      }
      const existingParts = db.prepare("SELECT id, available_qty, reserved_qty, purchase_price, created_at FROM spare_parts WHERE (available_qty + reserved_qty) > 0").all();
      for (const sp of existingParts) {
        const qty = (sp.available_qty || 0) + (sp.reserved_qty || 0);
        if (qty > 0 && !hasBatch.get("spare_part", sp.id)) {
          insertBatch.run("spare_part", sp.id, sp.purchase_price || 0, qty, qty, sp.created_at || now);
        }
      }
      const insertCat = db.prepare("INSERT OR IGNORE INTO categories (name, type, created_at) VALUES (?, ?, ?)");
      const accessoryCats = [
        "Phone Cases",
        "Screen Protectors",
        "Chargers",
        "USB-C Cables",
        "Lightning Cables",
        "Micro-USB Cables",
        "Wireless Chargers",
        "Car Chargers",
        "Power Banks",
        "Earphones",
        "Wired Headphones",
        "Wireless Earbuds"
      ];
      for (const c of accessoryCats) {
        insertCat.run(c, "accessory", now);
      }
      const extraSpareCats = [
        "Screens & Displays",
        "Batteries",
        "Charging Ports",
        "Charging Flex",
        "Power Buttons",
        "Volume Buttons",
        "Cameras",
        "Speakers",
        "Earpieces",
        "Microphones",
        "Motherboards & ICs",
        "SIM Trays",
        "Back Covers",
        "Frames & Back Glass",
        "Fingerprint Sensors",
        "Flex Cables",
        "Other"
      ];
      for (const c of extraSpareCats) {
        insertCat.run(c, "spare_part", now);
      }
      insertCat.run("Repair Loss", "expense", now);
      const insertBrand = db.prepare("INSERT OR IGNORE INTO brands (name, created_at) VALUES (?, ?)");
      const brandNames = [
        "Samsung",
        "Apple",
        "Xiaomi",
        "Redmi",
        "POCO",
        "Huawei",
        "Honor",
        "OPPO",
        "Realme",
        "Vivo",
        "OnePlus",
        "Motorola",
        "Nokia",
        "Tecno",
        "Infinix",
        "itel",
        "Google Pixel",
        "Sony",
        "Nothing",
        "Lenovo",
        "ZTE",
        "TCL",
        "Asus",
        "Meizu",
        "Blackview",
        "Ulefone",
        "Doogee",
        "Condor",
        "Iris",
        "Alcatel",
        "Wiko",
        "Other"
      ];
      for (const b of brandNames) {
        insertBrand.run(b, now);
      }
      db.prepare(
        "UPDATE settings SET value_json = ?, updated_at = ? WHERE key = 'store_name' AND value_json = ?"
      ).run(JSON.stringify("PIPO mobilePOS"), now, JSON.stringify("AR Mobile Shop"));
      const crossDupes = db.prepare(
        `SELECT p.barcode FROM products p
           JOIN spare_parts sp ON sp.barcode = p.barcode COLLATE NOCASE`
      ).all();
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
          "[PIPO mobilePOS] Detected cross-table duplicate barcodes during migration v3 (preserved without alteration):",
          crossDupes.map((d) => d.barcode)
        );
      }
    }
  },
  {
    version: 4,
    name: "pipo_mobilepos_v1_2",
    run: (db) => {
      const hasCol = (table, col) => {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all();
        return cols.some((c) => c.name === col);
      };
      if (!hasCol("phone_devices", "imei2")) {
        db.exec("ALTER TABLE phone_devices ADD COLUMN imei2 TEXT NOT NULL DEFAULT '';");
      }
      db.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_phone_devices_imei2 ON phone_devices(imei2) WHERE imei2 != '';"
      );
      if (!hasCol("purchase_items", "returned_qty")) {
        db.exec("ALTER TABLE purchase_items ADD COLUMN returned_qty REAL NOT NULL DEFAULT 0;");
      }
      if (!hasCol("return_items", "purchase_item_id")) {
        db.exec("ALTER TABLE return_items ADD COLUMN purchase_item_id INTEGER;");
      }
      if (!hasCol("expenses", "idempotency_key")) {
        db.exec("ALTER TABLE expenses ADD COLUMN idempotency_key TEXT;");
      }
      db.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_idempotency ON expenses(idempotency_key) WHERE idempotency_key IS NOT NULL;"
      );
      const retSqlRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='returns'").get();
      if (retSqlRow?.sql && (!retSqlRow.sql.includes("'transfer'") || !hasCol("returns", "debt_applied"))) {
        const existingCols = db.prepare("PRAGMA table_info(returns)").all().map(
          (c) => c.name
        );
        const colExpr = (name, fallback) => existingCols.includes(name) ? name : fallback;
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
            ${colExpr("debt_applied", "0")},
            ${colExpr("actual_refunded", "total_refund")},
            ${colExpr("exchange_diff", "0")},
            ${colExpr("cash_received", "0")},
            refund_method, exchange_sale_id, exchange_total, notes,
            ${colExpr("idempotency_key", "NULL")},
            user_id, user_name, created_at
          FROM returns;
          DROP TABLE returns;
          ALTER TABLE returns_new RENAME TO returns;
        `);
      }
      db.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_idempotency ON returns(idempotency_key) WHERE idempotency_key IS NOT NULL;"
      );
      const cmSqlRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='cash_movements'").get();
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
    }
  }
];
function applyMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    db.prepare("SELECT version FROM schema_migrations").all().map(
      (r) => r.version
    )
  );
  for (const m of MIGRATIONS) {
    if (!applied.has(m.version)) {
      const needsFkOff = m.version === 3 || m.version === 4;
      if (needsFkOff) db.exec("PRAGMA foreign_keys = OFF;");
      db.exec("BEGIN IMMEDIATE;");
      try {
        if (m.sql) db.exec(m.sql);
        if (m.run) m.run(db);
        db.prepare(
          "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)"
        ).run(m.version, m.name, (/* @__PURE__ */ new Date()).toISOString());
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      } finally {
        if (needsFkOff) db.exec("PRAGMA foreign_keys = ON;");
      }
    }
  }
}
function seedDefaultSettings(db) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)"
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(k, JSON.stringify(v), now);
  }
  const insertCat = db.prepare(
    "INSERT OR IGNORE INTO categories (name, type, created_at) VALUES (?, ?, ?)"
  );
  const expenseCats = ["Rent", "Electricity", "Internet", "Salaries", "Supplies", "Transport", "Maintenance", "Other"];
  for (const c of expenseCats) {
    insertCat.run(c, "expense", now);
  }
}
function getDb() {
  if (dbInstance) return dbInstance;
  const db = new DatabaseSync(paths.dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA synchronous = NORMAL;");
  applyMigrations(db);
  seedDefaultSettings(db);
  dbInstance = db;
  return db;
}
function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
    }
    try {
      dbInstance.close();
    } catch {
    }
    dbInstance = null;
  }
}
function withTransaction(fn) {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn(db);
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}
function getAllSettings() {
  const db = getDb();
  const rows = db.prepare("SELECT key, value_json FROM settings").all();
  const out = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      out[row.key] = JSON.parse(row.value_json);
    } catch {
      out[row.key] = row.value_json;
    }
  }
  return out;
}
function setSetting(key, value) {
  const db = getDb();
  db.prepare(
    "INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at"
  ).run(key, JSON.stringify(value), (/* @__PURE__ */ new Date()).toISOString());
}
function createBackup(options) {
  const db = getDb();
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const filename = `ar-backup-${options.type}-${stamp}.sqlite`;
  const targetDir = paths.backupsDir;
  fs.mkdirSync(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, filename);
  const escapedPath = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escapedPath}';`);
  const uploadsBackupDir = path.join(targetDir, `${filename}.uploads`);
  let includesUploads = 0;
  if (fs.existsSync(paths.uploadsDir) && fs.readdirSync(paths.uploadsDir).length > 0) {
    fs.cpSync(paths.uploadsDir, uploadsBackupDir, { recursive: true, force: true });
    includesUploads = 1;
  }
  const stat = fs.statSync(targetPath);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const info = db.prepare(
    "INSERT INTO backups (filename, file_path, size_bytes, type, includes_uploads, notes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    filename,
    targetPath,
    stat.size,
    options.type,
    includesUploads,
    options.notes || "",
    options.createdBy,
    now
  );
  return {
    id: Number(info.lastInsertRowid),
    filename,
    file_path: targetPath,
    size_bytes: stat.size,
    type: options.type,
    created_at: now
  };
}
function restoreFromBackup(backupId, performedBy) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM backups WHERE id = ?").get(backupId);
  if (!row) {
    throw new Error("Backup record not found");
  }
  const resolved = path.resolve(row.file_path);
  const allowedBase = path.resolve(paths.backupsDir) + path.sep;
  if (!resolved.startsWith(allowedBase) || !fs.existsSync(resolved)) {
    throw new Error("Backup file is missing or outside the allowed backup directory");
  }
  const testDb = new DatabaseSync(resolved, { readOnly: true });
  try {
    const check = testDb.prepare("PRAGMA integrity_check;").get();
    if (check?.integrity_check !== "ok") {
      throw new Error("Backup file failed SQLite integrity check");
    }
    const tables = testDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
    if (!tables) {
      throw new Error("Backup file is not a valid AR Mobile Shop database");
    }
  } finally {
    testDb.close();
  }
  createBackup({
    type: "pre_restore",
    createdBy: performedBy,
    notes: `Automatic safety backup before restoring ${row.filename}`
  });
  closeDb();
  for (const suffix of ["", "-wal", "-shm"]) {
    const p = paths.dbPath + suffix;
    if (fs.existsSync(p) && suffix !== "") {
      fs.unlinkSync(p);
    }
  }
  fs.copyFileSync(resolved, paths.dbPath);
  const uploadsBackupDir = path.join(paths.backupsDir, `${row.filename}.uploads`);
  if (row.includes_uploads && fs.existsSync(uploadsBackupDir)) {
    fs.cpSync(uploadsBackupDir, paths.uploadsDir, { recursive: true, force: true });
  }
  getDb();
}

// server/routes/authUsers.ts
import { Router } from "express";
import fs3 from "node:fs";
import path3 from "node:path";

// server/auth.ts
import crypto from "node:crypto";
var ALL_PERMISSIONS = [
  "dashboard.view",
  "pos.use",
  "sales.view",
  "sales.cancel",
  "sales.discount",
  "inventory.view",
  "inventory.manage",
  "inventory.edit_cost",
  "inventory.adjust_stock",
  "spare_parts.view",
  "spare_parts.manage",
  "repairs.view",
  "repairs.manage",
  "repairs.consume_parts",
  "purchases.view",
  "purchases.manage",
  "customers.view",
  "customers.manage",
  "suppliers.view",
  "suppliers.manage",
  "debts.view",
  "debts.manage",
  "returns.manage",
  "warranties.view",
  "warranties.manage",
  "cash.manage",
  "expenses.view",
  "expenses.manage",
  "reports.view",
  "reports.profit",
  "users.manage",
  "settings.manage",
  "backup.manage",
  "data.reset"
];
var ROLE_PRESETS = {
  admin: [...ALL_PERMISSIONS],
  manager: ALL_PERMISSIONS.filter((p) => !["users.manage", "data.reset"].includes(p)),
  cashier: [
    "dashboard.view",
    "pos.use",
    "sales.view",
    "sales.discount",
    "inventory.view",
    "spare_parts.view",
    "repairs.view",
    "customers.view",
    "customers.manage",
    "debts.view",
    "debts.manage",
    "returns.manage",
    "warranties.view",
    "cash.manage",
    "expenses.view"
  ],
  technician: [
    "dashboard.view",
    "inventory.view",
    "spare_parts.view",
    "spare_parts.manage",
    "repairs.view",
    "repairs.manage",
    "repairs.consume_parts",
    "warranties.view",
    "warranties.manage",
    "customers.view"
  ]
};
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function createSession(userId) {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const now = /* @__PURE__ */ new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1e3);
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return { token, expiresAt: expires.toISOString() };
}
function deleteSession(token) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}
function getUserFromToken(token) {
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db.prepare(
    `SELECT u.id, u.username, u.full_name, u.role, u.permissions_json, u.active, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
  ).get(tokenHash);
  if (!row || !row.active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  let permissions = [];
  try {
    permissions = JSON.parse(row.permissions_json);
  } catch {
    permissions = ROLE_PRESETS[row.role] || [];
  }
  if (row.role === "admin") {
    permissions = [...ALL_PERMISSIONS];
  }
  return {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    permissions,
    active: row.active
  };
}
function extractBearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}
function requireAuth(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const user = getUserFromToken(token);
  if (!user) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }
  req.user = user;
  next();
}
function hasPerm(user, perm) {
  if (!user) return false;
  if (user.role === "admin") return true;
  return user.permissions.includes(perm);
}
function requirePerm(perm) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!hasPerm(req.user, perm)) {
      res.status(403).json({ error: `Permission denied: ${perm}` });
      return;
    }
    next();
  };
}
function logActivity(user, action, entityType = "", entityId = "", details = "") {
  try {
    const db = getDb();
    db.prepare(
      "INSERT INTO activity_logs (user_id, user_name, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(
      user?.id ?? null,
      user?.full_name || user?.username || "System",
      action,
      entityType,
      String(entityId),
      details,
      (/* @__PURE__ */ new Date()).toISOString()
    );
  } catch {
  }
}

// server/helpers.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
function nextDocNo(seqKey, prefix, pad = 4) {
  const db = getDb();
  const year = (/* @__PURE__ */ new Date()).getFullYear();
  const fullKey = `${seqKey}_${year}`;
  db.prepare(
    "INSERT INTO sequences (key, current_value) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET current_value = current_value + 1"
  ).run(fullKey);
  const row = db.prepare("SELECT current_value FROM sequences WHERE key = ?").get(fullKey);
  return `${prefix}-${year}-${String(row.current_value).padStart(pad, "0")}`;
}
function generateEan13CheckDigit(first12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(first12[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? "0" : String(10 - mod);
}
function isBarcodeTaken(barcode, excludeTable, excludeId) {
  const db = getDb();
  const code = String(barcode || "").trim();
  if (!code) return false;
  const pHit = excludeTable === "products" && excludeId ? db.prepare("SELECT 1 FROM products WHERE barcode = ? COLLATE NOCASE AND id != ?").get(code, excludeId) : db.prepare("SELECT 1 FROM products WHERE barcode = ? COLLATE NOCASE").get(code);
  const spHit = excludeTable === "spare_parts" && excludeId ? db.prepare("SELECT 1 FROM spare_parts WHERE barcode = ? COLLATE NOCASE AND id != ?").get(code, excludeId) : db.prepare("SELECT 1 FROM spare_parts WHERE barcode = ? COLLATE NOCASE").get(code);
  return Boolean(pHit || spHit);
}
function generateBarcode(format = "EAN13") {
  for (let attempt = 0; attempt < 50; attempt++) {
    let candidate = "";
    if (format === "EAN13") {
      const prefix = "200";
      const body = String(crypto2.randomInt(1e8, 999999999));
      const first12 = prefix + body;
      candidate = first12 + generateEan13CheckDigit(first12);
    } else if (format === "EAN8") {
      const first7 = "2" + String(crypto2.randomInt(1e5, 999999));
      let sum = 0;
      for (let i = 0; i < 7; i++) {
        sum += Number(first7[i]) * (i % 2 === 0 ? 3 : 1);
      }
      const check = (10 - sum % 10) % 10;
      candidate = first7 + String(check);
    } else {
      const rand = crypto2.randomInt(1e7, 99999999);
      candidate = `PI${rand}`;
    }
    if (!isBarcodeTaken(candidate)) return candidate;
  }
  const fallback = `PI${Date.now()}${crypto2.randomInt(10, 99)}`;
  if (!isBarcodeTaken(fallback)) return fallback;
  throw new Error("Unable to generate a unique barcode after multiple attempts.");
}
function generateSku(prefix = "PRD") {
  const db = getDb();
  for (let attempt = 0; attempt < 25; attempt++) {
    const num = crypto2.randomInt(1e4, 99999);
    const candidate = `${prefix}-${num}`;
    const existsP = db.prepare("SELECT 1 FROM products WHERE sku = ?").get(candidate);
    const existsS = db.prepare("SELECT 1 FROM spare_parts WHERE sku = ?").get(candidate);
    if (!existsP && !existsS) return candidate;
  }
  return `${prefix}-${Date.now()}`;
}
function saveBase64Image(dataUrl, prefix = "img") {
  if (!dataUrl || typeof dataUrl !== "string") return "";
  if (dataUrl.startsWith("/api/uploads/")) return dataUrl;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error("Unsupported image format. Use PNG, JPG, or WEBP.");
  }
  const ext = match[1] === "jpeg" ? "jpg" : match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error("Image exceeds 5MB size limit.");
  }
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, "").slice(0, 20) || "img";
  const filename = `${safePrefix}-${Date.now()}-${crypto2.randomBytes(4).toString("hex")}.${ext}`;
  const fullPath = path2.resolve(paths.uploadsDir, filename);
  if (!fullPath.startsWith(path2.resolve(paths.uploadsDir) + path2.sep)) {
    throw new Error("Invalid upload path");
  }
  fs2.writeFileSync(fullPath, buffer);
  return `/api/uploads/${filename}`;
}
function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function addDays(isoDate, days) {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}
function addMonths(isoDate, months) {
  const d = new Date(isoDate);
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}
function getActiveCashSessionId() {
  const db = getDb();
  const row = db.prepare("SELECT id FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
  return row ? row.id : null;
}
function recordCashMovement(params) {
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
    params.referenceType || "",
    params.referenceId ?? null,
    params.userId ?? null,
    params.userName || "",
    (/* @__PURE__ */ new Date()).toISOString()
  );
  if (sessionId) {
    const delta = params.direction === "in" ? amount : -amount;
    db.prepare(
      "UPDATE cash_sessions SET expected_cash = ROUND(expected_cash + ?, 2) WHERE id = ?"
    ).run(delta, sessionId);
  }
}
function recomputeCustomerDebt(customerId) {
  const db = getDb();
  const sales = db.prepare(
    "SELECT COALESCE(SUM(remaining_balance), 0) AS bal FROM sales WHERE customer_id = ? AND status != 'cancelled'"
  ).get(customerId);
  const repairs = db.prepare(
    "SELECT COALESCE(SUM(remaining_balance), 0) AS bal FROM repairs WHERE customer_id = ? AND status != 'cancelled'"
  ).get(customerId);
  return round2((sales?.bal || 0) + (repairs?.bal || 0));
}
function recomputeSupplierDebt(supplierId) {
  const db = getDb();
  const row = db.prepare(
    "SELECT COALESCE(SUM(remaining_balance), 0) AS bal FROM purchases WHERE supplier_id = ? AND status != 'cancelled'"
  ).get(supplierId);
  return round2(row?.bal || 0);
}

// server/routes/authUsers.ts
var authUsersRouter = Router();
authUsersRouter.get("/auth/status", (_req, res) => {
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM users").get();
  const settings = getAllSettings();
  res.json({
    needsSetup: countRow.cnt === 0,
    storeName: settings.store_name || "PIPO mobilePOS",
    storeLogo: settings.store_logo || "",
    language: settings.language || "en"
  });
});
authUsersRouter.post("/auth/setup", (req, res) => {
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM users").get();
  if (countRow.cnt > 0) {
    res.status(409).json({ error: "Administrator account is already configured." });
    return;
  }
  const username = String(req.body?.username || "").trim();
  const fullName = String(req.body?.full_name || username).trim();
  const password = String(req.body?.password || "");
  const storeName = String(req.body?.store_name || "").trim();
  const language = ["en", "fr", "ar"].includes(req.body?.language) ? req.body.language : "en";
  if (username.length < 3) {
    res.status(400).json({ error: "Username must be at least 3 characters." });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const info = db.prepare(
    `INSERT INTO users (username, full_name, password_hash, role, permissions_json, active, created_at, last_login_at)
       VALUES (?, ?, ?, 'admin', ?, 1, ?, ?)`
  ).run(username, fullName || username, hashPassword(password), JSON.stringify(ALL_PERMISSIONS), now, now);
  if (storeName) {
    setSetting("store_name", storeName);
  }
  setSetting("language", language);
  const userId = Number(info.lastInsertRowid);
  const { token, expiresAt } = createSession(userId);
  const user = {
    id: userId,
    username,
    full_name: fullName || username,
    role: "admin",
    permissions: [...ALL_PERMISSIONS],
    active: 1
  };
  logActivity(user, "auth.setup", "user", userId, "Initialized administrator account");
  res.status(201).json({ token, expiresAt, user, settings: getAllSettings() });
});
authUsersRouter.post("/auth/login", (req, res) => {
  const db = getDb();
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!username || !password) {
    res.status(400).json({ error: "Username and password are required." });
    return;
  }
  const row = db.prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE").get(username);
  if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: "Invalid username or password." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now, row.id);
  const { token, expiresAt } = createSession(row.id);
  let permissions = [];
  try {
    permissions = JSON.parse(row.permissions_json);
  } catch {
    permissions = ROLE_PRESETS[row.role] || [];
  }
  if (row.role === "admin") permissions = [...ALL_PERMISSIONS];
  const user = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    permissions,
    active: row.active
  };
  logActivity(user, "auth.login", "user", row.id, "User signed in");
  res.json({ token, expiresAt, user, settings: getAllSettings() });
});
authUsersRouter.post("/auth/logout", requireAuth, (req, res) => {
  const token = extractBearer(req);
  if (token) deleteSession(token);
  logActivity(req.user, "auth.logout", "user", req.user?.id || "");
  res.json({ ok: true });
});
authUsersRouter.get("/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.user, settings: getAllSettings() });
});
authUsersRouter.get("/meta/permissions", requireAuth, (_req, res) => {
  res.json({ allPermissions: ALL_PERMISSIONS, rolePresets: ROLE_PRESETS });
});
authUsersRouter.get("/users", requireAuth, requirePerm("users.manage"), (_req, res) => {
  const db = getDb();
  const rows = db.prepare(
    "SELECT id, username, full_name, role, permissions_json, active, created_at, last_login_at FROM users ORDER BY id ASC"
  ).all();
  res.json(
    rows.map((r) => ({
      ...r,
      permissions: r.role === "admin" ? [...ALL_PERMISSIONS] : (() => {
        try {
          return JSON.parse(String(r.permissions_json || "[]"));
        } catch {
          return [];
        }
      })()
    }))
  );
});
authUsersRouter.get("/users/options", requireAuth, (_req, res) => {
  const db = getDb();
  const rows = db.prepare("SELECT id, username, full_name, role FROM users WHERE active = 1 ORDER BY full_name ASC").all();
  res.json(rows);
});
authUsersRouter.post("/users", requireAuth, requirePerm("users.manage"), (req, res) => {
  const db = getDb();
  const username = String(req.body?.username || "").trim();
  const fullName = String(req.body?.full_name || "").trim();
  const password = String(req.body?.password || "");
  const role = String(req.body?.role || "cashier");
  if (!username || username.length < 3) {
    res.status(400).json({ error: "Username must be at least 3 characters." });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }
  if (!["admin", "manager", "cashier", "technician"].includes(role)) {
    res.status(400).json({ error: "Invalid role." });
    return;
  }
  const dup = db.prepare("SELECT 1 FROM users WHERE username = ? COLLATE NOCASE").get(username);
  if (dup) {
    res.status(409).json({ error: "Username already exists." });
    return;
  }
  const permissions = role === "admin" ? [...ALL_PERMISSIONS] : Array.isArray(req.body?.permissions) ? req.body.permissions.filter(
    (p) => ALL_PERMISSIONS.includes(p)
  ) : ROLE_PRESETS[role];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const info = db.prepare(
    `INSERT INTO users (username, full_name, password_hash, role, permissions_json, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
  ).run(username, fullName || username, hashPassword(password), role, JSON.stringify(permissions), now);
  logActivity(req.user, "users.create", "user", Number(info.lastInsertRowid), `Created ${username} (${role})`);
  res.status(201).json({ id: Number(info.lastInsertRowid), username, full_name: fullName || username, role, permissions, active: 1 });
});
authUsersRouter.put("/users/:id", requireAuth, requirePerm("users.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  const fullName = String(req.body?.full_name ?? existing.username).trim();
  const role = ["admin", "manager", "cashier", "technician"].includes(req.body?.role) ? req.body.role : existing.role;
  const active = req.body?.active === void 0 ? existing.active : req.body.active ? 1 : 0;
  if (existing.id === req.user?.id && !active) {
    res.status(400).json({ error: "You cannot deactivate your own account." });
    return;
  }
  const permissions = role === "admin" ? [...ALL_PERMISSIONS] : Array.isArray(req.body?.permissions) ? req.body.permissions.filter(
    (p) => ALL_PERMISSIONS.includes(p)
  ) : ROLE_PRESETS[role];
  db.prepare(
    "UPDATE users SET full_name = ?, role = ?, permissions_json = ?, active = ? WHERE id = ?"
  ).run(fullName, role, JSON.stringify(permissions), active, id);
  if (req.body?.password && String(req.body.password).length >= 6) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      hashPassword(String(req.body.password)),
      id
    );
  }
  if (!active) {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  }
  logActivity(req.user, "users.update", "user", id, `Updated ${existing.username} (${role}, active=${active})`);
  res.json({ ok: true });
});
authUsersRouter.get("/activity-logs", requireAuth, requirePerm("users.manage"), (req, res) => {
  const db = getDb();
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const rows = db.prepare("SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?").all(limit);
  res.json(rows);
});
authUsersRouter.get("/settings", requireAuth, (_req, res) => {
  res.json(getAllSettings());
});
authUsersRouter.put("/settings", requireAuth, (req, res) => {
  const incoming = req.body || {};
  const keys = Object.keys(incoming);
  const onlyLang = keys.length > 0 && keys.every((k) => k === "language");
  if (!onlyLang && !req.user?.permissions.includes("settings.manage") && req.user?.role !== "admin") {
    res.status(403).json({ error: "Permission denied: settings.manage" });
    return;
  }
  for (const [key, val] of Object.entries(incoming)) {
    if (key === "store_logo" && typeof val === "string" && val.startsWith("data:image/")) {
      const savedUrl = saveBase64Image(val, "logo");
      setSetting("store_logo", savedUrl);
    } else if (key === "language") {
      if (["en", "fr", "ar"].includes(String(val))) setSetting("language", val);
    } else {
      setSetting(key, val);
    }
  }
  logActivity(req.user, "settings.update", "settings", "", `Updated: ${keys.join(", ")}`);
  res.json(getAllSettings());
});
authUsersRouter.get("/backups", requireAuth, requirePerm("backup.manage"), (_req, res) => {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM backups ORDER BY id DESC").all();
  res.json({ backups: rows, dataDir: paths.dataDir, backupsDir: paths.backupsDir });
});
authUsersRouter.post("/backups", requireAuth, requirePerm("backup.manage"), (req, res) => {
  const type = req.body?.type === "auto" ? "auto" : "manual";
  const notes = String(req.body?.notes || "");
  const backup = createBackup({
    type,
    createdBy: req.user?.full_name || req.user?.username || "Admin",
    notes
  });
  logActivity(req.user, "backup.create", "backup", backup.id, backup.filename);
  res.status(201).json(backup);
});
authUsersRouter.get("/backups/:id/download", requireAuth, requirePerm("backup.manage"), (req, res) => {
  const db = getDb();
  const row = db.prepare("SELECT * FROM backups WHERE id = ?").get(Number(req.params.id));
  if (!row) {
    res.status(404).json({ error: "Backup not found" });
    return;
  }
  const resolved = path3.resolve(row.file_path);
  const allowedBase = path3.resolve(paths.backupsDir) + path3.sep;
  if (!resolved.startsWith(allowedBase) || !fs3.existsSync(resolved)) {
    res.status(404).json({ error: "Backup file not found on disk" });
    return;
  }
  res.download(resolved, row.filename);
});
authUsersRouter.post("/backups/:id/restore", requireAuth, requirePerm("backup.manage"), (req, res) => {
  const id = Number(req.params.id);
  try {
    restoreFromBackup(id, req.user?.full_name || req.user?.username || "Admin");
    logActivity(req.user, "backup.restore", "backup", id, "Restored database from backup");
    res.json({ ok: true, message: "Database restored successfully." });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Restore failed" });
  }
});
authUsersRouter.post("/system/reset", requireAuth, requirePerm("data.reset"), (req, res) => {
  const confirmText = String(req.body?.confirm || "");
  if (confirmText !== "RESET") {
    res.status(400).json({ error: "Confirmation text must be RESET." });
    return;
  }
  const backup = createBackup({
    type: "pre_reset",
    createdBy: req.user?.full_name || req.user?.username || "Admin",
    notes: "Automatic safety backup before shop data reset"
  });
  const db = getDb();
  const tablesToClear = [
    "return_items",
    "returns",
    "warranty_claims",
    "warranties",
    "repair_parts",
    "repairs",
    "purchase_items",
    "purchases",
    "sale_items",
    "sales",
    "payments",
    "cash_movements",
    "cash_sessions",
    "expenses",
    "inventory_movements",
    "phone_devices",
    "spare_parts",
    "products",
    "brands",
    "customers",
    "suppliers",
    "sequences"
  ];
  db.exec("BEGIN IMMEDIATE;");
  try {
    for (const t of tablesToClear) {
      db.exec(`DELETE FROM ${t};`);
    }
    db.exec("DELETE FROM categories WHERE type IN ('product','spare_part');");
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
  logActivity(req.user, "system.reset", "system", "", `Pre-reset backup: ${backup.filename}`);
  res.json({ ok: true, backup });
});
authUsersRouter.get("/uploads/:filename", (req, res) => {
  const filename = path3.basename(String(req.params.filename || ""));
  const resolved = path3.resolve(paths.uploadsDir, filename);
  const base = path3.resolve(paths.uploadsDir) + path3.sep;
  if (!resolved.startsWith(base) || !fs3.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.sendFile(resolved);
});

// server/routes/catalog.ts
import { Router as Router2 } from "express";

// server/fifo.ts
function r2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function computeFifoConsumption(batches, quantity, fallbackUnitCost = 0) {
  const targetQty = Math.max(0, r2(quantity));
  let remaining = targetQty;
  let totalCost = 0;
  let totalConsumed = 0;
  const slices = [];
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
      line_cost: lineCost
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
    unit_cost: effectiveUnitCost
  };
}

// server/routes/catalog.ts
var catalogRouter = Router2();
catalogRouter.get("/categories", requireAuth, (req, res) => {
  const db = getDb();
  const type = String(req.query.type || "");
  const baseSelect = `
    SELECT c.*,
      CASE c.type
        WHEN 'product' THEN (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.product_type != 'accessory')
        WHEN 'accessory' THEN (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.product_type = 'accessory')
        WHEN 'spare_part' THEN (SELECT COUNT(*) FROM spare_parts sp WHERE sp.category_id = c.id)
        WHEN 'expense' THEN (SELECT COUNT(*) FROM expenses e WHERE e.category = c.name)
        ELSE 0
      END AS item_count
    FROM categories c
  `;
  const rows = type ? db.prepare(`${baseSelect} WHERE c.type = ? ORDER BY c.name ASC`).all(type) : db.prepare(`${baseSelect} ORDER BY c.type ASC, c.name ASC`).all();
  res.json(rows);
});
function canManageCategoryType(user, type) {
  if (!user) return false;
  if (user.role === "admin" || user.role === "manager") return true;
  if (type === "product" || type === "accessory") return hasPerm(user, "inventory.manage");
  if (type === "spare_part") return hasPerm(user, "spare_parts.manage");
  if (type === "expense") return hasPerm(user, "expenses.manage");
  return false;
}
catalogRouter.post("/categories", requireAuth, (req, res) => {
  const db = getDb();
  const name = String(req.body?.name || "").trim();
  const type = String(req.body?.type || "product");
  if (!name || !["product", "accessory", "spare_part", "expense"].includes(type)) {
    res.status(400).json({ error: "Valid category name and type are required." });
    return;
  }
  if (!canManageCategoryType(req.user, type)) {
    res.status(403).json({ error: "Permission denied for this category type." });
    return;
  }
  const dup = db.prepare("SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE AND type = ?").get(name, type);
  if (dup) {
    res.status(409).json({ error: "Category already exists." });
    return;
  }
  try {
    const info = db.prepare("INSERT INTO categories (name, type, created_at) VALUES (?, ?, ?)").run(name, type, (/* @__PURE__ */ new Date()).toISOString());
    const id = Number(info.lastInsertRowid);
    logActivity(req.user, "categories.create", "category", id, `${name} (${type})`);
    res.status(201).json({ id, name, type, item_count: 0 });
  } catch {
    res.status(409).json({ error: "Category already exists." });
  }
});
catalogRouter.put("/categories/:id", requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM categories WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Category not found." });
    return;
  }
  if (!canManageCategoryType(req.user, existing.type)) {
    res.status(403).json({ error: "Permission denied for this category type." });
    return;
  }
  const name = String(req.body?.name || "").trim();
  if (!name) {
    res.status(400).json({ error: "Category name is required." });
    return;
  }
  const dup = db.prepare("SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE AND type = ? AND id != ?").get(name, existing.type, id);
  if (dup) {
    res.status(409).json({ error: "Category already exists." });
    return;
  }
  withTransaction((tx) => {
    tx.prepare("UPDATE categories SET name = ? WHERE id = ?").run(name, id);
    if (existing.type === "expense" && existing.name !== name) {
      tx.prepare("UPDATE expenses SET category = ? WHERE category = ?").run(name, existing.name);
    }
  });
  logActivity(req.user, "categories.update", "category", id, `${existing.name} -> ${name}`);
  res.json(db.prepare("SELECT * FROM categories WHERE id = ?").get(id));
});
catalogRouter.delete("/categories/:id", requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM categories WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Category not found." });
    return;
  }
  if (!canManageCategoryType(req.user, existing.type)) {
    res.status(403).json({ error: "Permission denied for this category type." });
    return;
  }
  db.prepare("DELETE FROM categories WHERE id = ?").run(id);
  logActivity(req.user, "categories.delete", "category", id, `${existing.name} (${existing.type})`);
  res.json({ ok: true });
});
catalogRouter.get("/brands", requireAuth, (_req, res) => {
  res.json(getDb().prepare("SELECT * FROM brands ORDER BY name ASC").all());
});
catalogRouter.post("/brands", requireAuth, requirePerm("inventory.manage"), (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) {
    res.status(400).json({ error: "Brand name is required." });
    return;
  }
  const dup = getDb().prepare("SELECT 1 FROM brands WHERE name = ? COLLATE NOCASE").get(name);
  if (dup) {
    res.status(409).json({ error: "Brand already exists." });
    return;
  }
  try {
    const info = getDb().prepare("INSERT INTO brands (name, created_at) VALUES (?, ?)").run(name, (/* @__PURE__ */ new Date()).toISOString());
    res.status(201).json({ id: Number(info.lastInsertRowid), name });
  } catch {
    res.status(409).json({ error: "Brand already exists." });
  }
});
catalogRouter.delete("/brands/:id", requireAuth, requirePerm("inventory.manage"), (req, res) => {
  const info = getDb().prepare("DELETE FROM brands WHERE id = ?").run(Number(req.params.id));
  if (info.changes === 0) {
    res.status(404).json({ error: "Brand not found." });
    return;
  }
  res.json({ ok: true });
});
catalogRouter.post("/barcode/generate", requireAuth, (req, res) => {
  const format = String(req.body?.format || "EAN13").toUpperCase();
  const prefix = String(req.body?.prefix || "PRD").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "PRD";
  res.json({
    barcode: generateBarcode(format),
    sku: generateSku(prefix),
    format
  });
});
catalogRouter.get("/barcode/lookup", requireAuth, (req, res) => {
  const code = String(req.query.code || "").trim();
  if (!code) {
    res.status(400).json({ error: "Barcode or IMEI is required." });
    return;
  }
  const db = getDb();
  const device = db.prepare(
    `SELECT d.*, p.name AS product_name, p.sku, p.barcode, p.brand, p.model, p.selling_price AS product_selling_price, p.purchase_price AS product_purchase_price, p.product_type
       FROM phone_devices d
       JOIN products p ON p.id = d.product_id
       WHERE d.imei = ? COLLATE NOCASE OR (d.imei2 != '' AND d.imei2 = ? COLLATE NOCASE) OR (d.serial_number != '' AND d.serial_number = ? COLLATE NOCASE)`
  ).get(code, code, code);
  if (device) {
    res.json({ matchType: "phone_device", item: device });
    return;
  }
  const product = db.prepare(
    `SELECT p.*, c.name AS category_name, s.name AS supplier_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.barcode = ? COLLATE NOCASE OR p.sku = ? COLLATE NOCASE`
  ).get(code, code);
  if (product) {
    res.json({ matchType: "product", item: product });
    return;
  }
  const part = db.prepare(
    `SELECT sp.*, c.name AS category_name, s.name AS supplier_name
       FROM spare_parts sp
       LEFT JOIN categories c ON c.id = sp.category_id
       LEFT JOIN suppliers s ON s.id = sp.supplier_id
       WHERE sp.barcode = ? COLLATE NOCASE OR sp.sku = ? COLLATE NOCASE`
  ).get(code, code);
  if (part) {
    res.json({ matchType: "spare_part", item: part });
    return;
  }
  res.status(404).json({ error: "No product, accessory, IMEI, or spare part found for this barcode." });
});
catalogRouter.get("/search", requireAuth, (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  if (!q) {
    res.json({ products: [], accessories: [], spare_parts: [], devices: [] });
    return;
  }
  const like = `%${q}%`;
  const canSeeCost = hasPerm(req.user, "inventory.edit_cost") || hasPerm(req.user, "reports.profit") || req.user?.role === "admin" || req.user?.role === "manager";
  const prodRows = db.prepare(
    `SELECT p.*, c.name AS category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.status = 'active' AND p.product_type != 'accessory'
         AND (p.name LIKE ? OR p.brand LIKE ? OR p.model LIKE ? OR p.barcode LIKE ?
              OR p.ram LIKE ? OR p.storage LIKE ? OR p.color LIKE ? OR c.name LIKE ?
              OR EXISTS (SELECT 1 FROM phone_devices d WHERE d.product_id = p.id AND d.imei LIKE ?))
       ORDER BY p.updated_at DESC LIMIT 20`
  ).all(like, like, like, like, like, like, like, like, like);
  const accRows = db.prepare(
    `SELECT p.id, p.name, p.barcode, p.barcode_format, p.category_id, c.name AS category_name,
              p.purchase_price, p.selling_price, p.quantity, p.product_type
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.status = 'active' AND p.product_type = 'accessory'
         AND (p.name LIKE ? OR p.barcode LIKE ? OR c.name LIKE ?)
       ORDER BY p.updated_at DESC LIMIT 20`
  ).all(like, like, like);
  const partRows = db.prepare(
    `SELECT sp.*, c.name AS category_name
       FROM spare_parts sp
       LEFT JOIN categories c ON c.id = sp.category_id
       WHERE sp.name LIKE ? OR sp.barcode LIKE ? OR sp.compatible_brand LIKE ? OR sp.compatible_model LIKE ? OR c.name LIKE ?
       ORDER BY sp.updated_at DESC LIMIT 20`
  ).all(like, like, like, like, like);
  const devRows = db.prepare(
    `SELECT d.id, d.product_id, d.imei, d.imei2, d.color, d.storage, d.ram, d.status, d.selling_price,
              p.name AS product_name, p.brand, p.model, p.barcode, c.name AS category_name
       FROM phone_devices d
       JOIN products p ON p.id = d.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE d.imei LIKE ? OR (d.imei2 != '' AND d.imei2 LIKE ?) OR (d.serial_number != '' AND d.serial_number LIKE ?)
       ORDER BY d.id DESC LIMIT 15`
  ).all(like, like, like);
  res.json({
    products: canSeeCost ? prodRows : prodRows.map((r) => ({ ...r, purchase_price: 0 })),
    accessories: canSeeCost ? accRows : accRows.map((r) => ({ ...r, purchase_price: 0 })),
    spare_parts: canSeeCost || req.user?.role === "technician" ? partRows : partRows.map((r) => ({ ...r, purchase_price: 0 })),
    devices: devRows
  });
});
catalogRouter.get("/products", requireAuth, requirePerm("inventory.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
  const brand = String(req.query.brand || "").trim();
  const type = String(req.query.product_type || "").trim();
  const excludeType = String(req.query.exclude_type || "").trim();
  const stockFilter = String(req.query.stock_filter || "").trim();
  const activeOnly = req.query.active_only === "1";
  const where = [];
  const params = [];
  if (q) {
    where.push(
      `(p.name LIKE ? OR p.barcode LIKE ? OR p.brand LIKE ? OR p.model LIKE ? OR p.ram LIKE ? OR p.storage LIKE ? OR p.color LIKE ? OR c.name LIKE ?
        OR EXISTS (SELECT 1 FROM phone_devices d WHERE d.product_id = p.id AND (d.imei LIKE ? OR (d.imei2 != '' AND d.imei2 LIKE ?))))`
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like, like, like, like);
  }
  if (categoryId) {
    where.push("p.category_id = ?");
    params.push(categoryId);
  }
  if (brand) {
    where.push("p.brand = ? COLLATE NOCASE");
    params.push(brand);
  }
  if (type && ["phone", "accessory", "general"].includes(type)) {
    where.push("p.product_type = ?");
    params.push(type);
  }
  if (excludeType && ["phone", "accessory", "general"].includes(excludeType)) {
    where.push("p.product_type != ?");
    params.push(excludeType);
  }
  if (activeOnly) {
    where.push("p.status = 'active'");
  }
  if (stockFilter === "low") {
    where.push("p.quantity > 0 AND p.quantity <= p.min_stock");
  } else if (stockFilter === "out") {
    where.push("p.quantity <= 0");
  }
  const sql = `
    SELECT p.*, c.name AS category_name, s.name AS supplier_name,
      (SELECT COUNT(*) FROM phone_devices d WHERE d.product_id = p.id AND d.status = 'in_stock') AS available_imeis,
      (SELECT COUNT(*) FROM stock_batches sb WHERE sb.item_type = 'product' AND sb.item_id = p.id AND sb.remaining_qty > 0) AS batch_count,
      (SELECT MIN(sb.unit_cost) FROM stock_batches sb WHERE sb.item_type = 'product' AND sb.item_id = p.id AND sb.remaining_qty > 0) AS batch_min_cost,
      (SELECT MAX(sb.unit_cost) FROM stock_batches sb WHERE sb.item_type = 'product' AND sb.item_id = p.id AND sb.remaining_qty > 0) AS batch_max_cost,
      (SELECT ROUND(SUM(sb.remaining_qty * sb.unit_cost) / NULLIF(SUM(sb.remaining_qty), 0), 2)
       FROM stock_batches sb WHERE sb.item_type = 'product' AND sb.item_id = p.id AND sb.remaining_qty > 0) AS batch_avg_cost
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY p.updated_at DESC, p.id DESC
    LIMIT 500
  `;
  const rows = db.prepare(sql).all(...params);
  const canSeeCost = hasPerm(req.user, "inventory.edit_cost") || hasPerm(req.user, "reports.profit") || req.user?.role === "admin" || req.user?.role === "manager";
  res.json(
    canSeeCost ? rows : rows.map((r) => ({ ...r, purchase_price: 0, batch_min_cost: 0, batch_max_cost: 0, batch_avg_cost: 0 }))
  );
});
catalogRouter.get("/stock-batches", requireAuth, (req, res) => {
  const canSeeCost = hasPerm(req.user, "inventory.edit_cost") || hasPerm(req.user, "reports.profit") || req.user?.role === "admin" || req.user?.role === "manager";
  if (!canSeeCost) {
    res.status(403).json({ error: "Permission denied." });
    return;
  }
  const itemType = req.query.item_type === "spare_part" ? "spare_part" : "product";
  const itemId = Number(req.query.item_id);
  if (!itemId) {
    res.status(400).json({ error: "item_id is required." });
    return;
  }
  const rows = getDb().prepare(
    `SELECT * FROM stock_batches WHERE item_type = ? AND item_id = ? AND remaining_qty > 0 ORDER BY created_at ASC, id ASC`
  ).all(itemType, itemId);
  res.json(rows);
});
catalogRouter.post("/products", requireAuth, requirePerm("inventory.manage"), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) {
    res.status(400).json({ error: "Product name is required." });
    return;
  }
  const barcodeFormat = ["EAN13", "EAN8", "CODE128"].includes(String(b.barcode_format || "").toUpperCase()) ? String(b.barcode_format).toUpperCase() : "CODE128";
  const productType = ["phone", "accessory", "general"].includes(b.product_type) ? b.product_type : "general";
  const sku = String(b.sku || "").trim() || generateSku(productType === "phone" ? "PHN" : productType === "accessory" ? "ACC" : "PRD");
  let barcode = String(b.barcode || "").trim();
  const autoGenerated = !barcode;
  const db = getDb();
  if (autoGenerated) {
    try {
      barcode = generateBarcode(barcodeFormat);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Could not generate unique barcode." });
      return;
    }
  } else if (isBarcodeTaken(barcode)) {
    res.status(409).json({ error: "Barcode already assigned to another item." });
    return;
  }
  let imageUrl = "";
  if (b.image_url) {
    try {
      imageUrl = saveBase64Image(String(b.image_url), "prd");
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid image" });
      return;
    }
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const initQty = Math.max(0, round2(b.quantity || 0));
  const purchasePrice = Math.max(0, round2(b.purchase_price || 0));
  const sellingPrice = Math.max(0, round2(b.selling_price || 0));
  const brand = productType === "phone" ? String(b.brand || "").trim() : "";
  const model = productType === "phone" ? String(b.model || "").trim() : "";
  if (productType === "phone" && !brand) {
    res.status(400).json({ error: "Phone brand is required." });
    return;
  }
  const ram = productType === "phone" ? String(b.ram || "").trim() : "";
  const storage = productType === "phone" ? String(b.storage || "").trim() : "";
  const color = productType === "phone" ? String(b.color || "").trim() : "";
  try {
    const created = withTransaction((tx) => {
      const info = tx.prepare(
        `INSERT INTO products
           (sku, barcode, barcode_format, name, category_id, brand, model, ram, storage, color, description, product_type,
            purchase_price, selling_price, quantity, min_stock, max_stock, supplier_id, image_url,
            status, shelf_location, warranty_months, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        sku,
        barcode,
        barcodeFormat,
        name,
        b.category_id ? Number(b.category_id) : null,
        brand,
        model,
        ram,
        storage,
        color,
        productType === "accessory" ? "" : String(b.description || "").trim(),
        productType,
        purchasePrice,
        sellingPrice,
        initQty,
        productType === "accessory" ? 0 : round2(b.min_stock || 0),
        productType === "accessory" ? 0 : round2(b.max_stock || 0),
        productType === "accessory" ? null : b.supplier_id ? Number(b.supplier_id) : null,
        imageUrl,
        b.status === "inactive" ? "inactive" : "active",
        productType === "accessory" ? "" : String(b.shelf_location || "").trim(),
        productType === "accessory" ? 0 : Math.max(0, Number(b.warranty_months) || 0),
        now,
        now
      );
      const id = Number(info.lastInsertRowid);
      if (initQty > 0) {
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('product', ?, ?, 'opening_stock', ?, 0, ?, 'Initial stock', 'product', ?, ?, ?, ?)`
        ).run(id, name, initQty, initQty, id, req.user?.id ?? null, req.user?.full_name || "", now);
        tx.prepare(
          `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, unit_cost, received_qty, remaining_qty, created_at)
           VALUES ('product', ?, 'opening_stock', ?, ?, ?, ?, ?)`
        ).run(id, id, purchasePrice, initQty, initQty, now);
      }
      return id;
    });
    logActivity(req.user, "products.create", "product", created, `Created ${name} (${productType})`);
    res.status(201).json(db.prepare("SELECT * FROM products WHERE id = ?").get(created));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create item.";
    if (/UNIQUE|Duplicate barcode/i.test(msg)) {
      res.status(409).json({ error: "Barcode already assigned to another item." });
      return;
    }
    res.status(400).json({ error: msg });
  }
});
catalogRouter.put("/products/:id", requireAuth, requirePerm("inventory.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Product not found." });
    return;
  }
  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  const sku = String(b.sku || existing.sku).trim() || String(existing.sku);
  const barcode = String(b.barcode ?? existing.barcode).trim();
  if (!name) {
    res.status(400).json({ error: "Product name is required." });
    return;
  }
  if (!barcode) {
    res.status(400).json({ error: "Barcode cannot be empty." });
    return;
  }
  if (barcode.toLowerCase() !== String(existing.barcode).toLowerCase() && isBarcodeTaken(barcode, "products", id)) {
    res.status(409).json({ error: "Barcode already assigned to another item." });
    return;
  }
  const canEditCost = hasPerm(req.user, "inventory.edit_cost") || req.user?.role === "admin" || req.user?.role === "manager";
  const newPurchasePrice = canEditCost ? Math.max(0, round2(b.purchase_price ?? existing.purchase_price)) : Number(existing.purchase_price);
  const newSellingPrice = Math.max(0, round2(b.selling_price ?? existing.selling_price));
  const oldPurchasePrice = Number(existing.purchase_price) || 0;
  const oldSellingPrice = Number(existing.selling_price) || 0;
  let imageUrl = String(existing.image_url || "");
  if (b.image_url !== void 0) {
    try {
      imageUrl = b.image_url ? saveBase64Image(String(b.image_url), "prd") : "";
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid image" });
      return;
    }
  }
  const productType = ["phone", "accessory", "general"].includes(String(b.product_type ?? existing.product_type)) ? String(b.product_type ?? existing.product_type) : "general";
  const brand = productType === "phone" ? String(b.brand ?? existing.brand ?? "").trim() : "";
  const model = productType === "phone" ? String(b.model ?? existing.model ?? "").trim() : "";
  if (productType === "phone" && !brand) {
    res.status(400).json({ error: "Phone brand is required." });
    return;
  }
  const ram = productType === "phone" ? String(b.ram ?? existing.ram ?? "").trim() : "";
  const storage = productType === "phone" ? String(b.storage ?? existing.storage ?? "").trim() : "";
  const color = productType === "phone" ? String(b.color ?? existing.color ?? "").trim() : "";
  try {
    db.prepare(
      `UPDATE products SET
        sku = ?, barcode = ?, barcode_format = ?, name = ?, category_id = ?, brand = ?, model = ?,
        ram = ?, storage = ?, color = ?,
        description = ?, product_type = ?, purchase_price = ?, selling_price = ?, min_stock = ?,
        max_stock = ?, supplier_id = ?, image_url = ?, status = ?, shelf_location = ?,
        warranty_months = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      sku,
      barcode,
      ["EAN13", "EAN8", "CODE128"].includes(String(b.barcode_format || existing.barcode_format).toUpperCase()) ? String(b.barcode_format || existing.barcode_format).toUpperCase() : "CODE128",
      name,
      b.category_id !== void 0 ? b.category_id ? Number(b.category_id) : null : existing.category_id,
      brand,
      model,
      ram,
      storage,
      color,
      productType === "accessory" ? "" : String(b.description ?? existing.description).trim(),
      productType,
      newPurchasePrice,
      newSellingPrice,
      round2(b.min_stock ?? existing.min_stock),
      round2(b.max_stock ?? existing.max_stock),
      b.supplier_id !== void 0 ? b.supplier_id ? Number(b.supplier_id) : null : existing.supplier_id,
      imageUrl,
      b.status === "inactive" ? "inactive" : "active",
      String(b.shelf_location ?? existing.shelf_location).trim(),
      Math.max(0, Number(b.warranty_months ?? existing.warranty_months) || 0),
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Update failed";
    if (/UNIQUE|Duplicate barcode/i.test(msg)) {
      res.status(409).json({ error: "Barcode already assigned to another item." });
      return;
    }
    res.status(400).json({ error: msg });
    return;
  }
  const priceChanges = [];
  if (newPurchasePrice !== oldPurchasePrice) {
    priceChanges.push(`purchase: ${oldPurchasePrice} -> ${newPurchasePrice}`);
  }
  if (newSellingPrice !== oldSellingPrice) {
    priceChanges.push(`selling: ${oldSellingPrice} -> ${newSellingPrice}`);
  }
  if (priceChanges.length > 0) {
    logActivity(req.user, "products.price_change", "product", id, `${name}: ${priceChanges.join(", ")}`);
  } else {
    logActivity(req.user, "products.update", "product", id, `Updated ${name}`);
  }
  res.json(db.prepare("SELECT * FROM products WHERE id = ?").get(id));
});
catalogRouter.post("/products/:id/price", requireAuth, (req, res) => {
  if (!hasPerm(req.user, "inventory.edit_cost") && !hasPerm(req.user, "inventory.manage") && req.user?.role !== "admin" && req.user?.role !== "manager") {
    res.status(403).json({ error: "Permission denied." });
    return;
  }
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT id, name, purchase_price, selling_price FROM products WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Product not found." });
    return;
  }
  const canEditCost = hasPerm(req.user, "inventory.edit_cost") || req.user?.role === "admin" || req.user?.role === "manager";
  const newPurchase = req.body?.purchase_price !== void 0 && canEditCost ? Math.max(0, round2(req.body.purchase_price)) : existing.purchase_price;
  const newSelling = req.body?.selling_price !== void 0 ? Math.max(0, round2(req.body.selling_price)) : existing.selling_price;
  db.prepare("UPDATE products SET purchase_price = ?, selling_price = ?, updated_at = ? WHERE id = ?").run(
    newPurchase,
    newSelling,
    (/* @__PURE__ */ new Date()).toISOString(),
    id
  );
  const changes = [];
  if (newPurchase !== existing.purchase_price) changes.push(`purchase: ${existing.purchase_price} -> ${newPurchase}`);
  if (newSelling !== existing.selling_price) changes.push(`selling: ${existing.selling_price} -> ${newSelling}`);
  if (changes.length > 0) {
    logActivity(req.user, "products.price_change", "product", id, `${existing.name}: ${changes.join(", ")}`);
  }
  res.json(db.prepare("SELECT * FROM products WHERE id = ?").get(id));
});
catalogRouter.delete("/products/:id", requireAuth, requirePerm("inventory.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const usedInSales = db.prepare("SELECT 1 FROM sale_items WHERE product_id = ?").get(id);
  if (usedInSales) {
    db.prepare("UPDATE products SET status = 'inactive', updated_at = ? WHERE id = ?").run(
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
    res.json({ ok: true, deactivated: true });
    return;
  }
  db.prepare("DELETE FROM products WHERE id = ?").run(id);
  logActivity(req.user, "products.delete", "product", id);
  res.json({ ok: true });
});
catalogRouter.post(
  "/products/:id/adjust",
  requireAuth,
  requirePerm("inventory.adjust_stock"),
  (req, res) => {
    const id = Number(req.params.id);
    const movementType = String(req.body?.movement_type || "adjustment_in");
    const qty = round2(Math.abs(Number(req.body?.quantity) || 0));
    const reason = String(req.body?.reason || "").trim();
    if (!reason) {
      res.status(400).json({ error: "Reason is required for every stock adjustment." });
      return;
    }
    try {
      const updated = withTransaction((tx) => {
        const p = tx.prepare("SELECT * FROM products WHERE id = ?").get(id);
        if (!p) throw new Error("Product not found.");
        let newQty = p.quantity;
        let delta = 0;
        if (movementType === "stocktake") {
          newQty = Math.max(0, round2(Number(req.body?.new_quantity ?? p.quantity)));
          delta = round2(newQty - p.quantity);
        } else if (["adjustment_in", "return_good"].includes(movementType)) {
          delta = qty;
          newQty = round2(p.quantity + qty);
        } else {
          delta = -qty;
          newQty = round2(p.quantity - qty);
          if (newQty < 0) throw new Error("Resulting stock cannot be negative.");
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(newQty, now, id);
        if (delta > 0) {
          tx.prepare(
            `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
             VALUES ('product', ?, ?, ?, ?, ?, ?, ?)`
          ).run(id, movementType === "return_good" ? "return" : "adjustment", id, delta, delta, round2(req.body?.unit_cost ?? p.purchase_price), now);
        } else if (delta < 0) {
          const batches = tx.prepare(
            `SELECT id, remaining_qty, unit_cost FROM stock_batches
               WHERE item_type = 'product' AND item_id = ? AND remaining_qty > 0
               ORDER BY created_at ASC, id ASC`
          ).all(id);
          const fifo = computeFifoConsumption(batches, Math.abs(delta), p.purchase_price);
          for (const slice of fifo.slices) {
            tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?").run(
              slice.qty,
              slice.batch_id
            );
          }
        }
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('product', ?, ?, ?, ?, ?, ?, ?, 'adjustment', ?, ?, ?, ?)`
        ).run(id, p.name, movementType, delta, p.quantity, newQty, reason, id, req.user?.id ?? null, req.user?.full_name || "", now);
        return tx.prepare("SELECT * FROM products WHERE id = ?").get(id);
      });
      logActivity(req.user, "products.adjust", "product", id, `${movementType}: ${reason}`);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Adjustment failed" });
    }
  }
);
catalogRouter.get("/devices", requireAuth, requirePerm("inventory.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const status = String(req.query.status || "").trim();
  const productId = req.query.product_id ? Number(req.query.product_id) : null;
  const where = [];
  const params = [];
  if (q) {
    where.push("(d.imei LIKE ? OR (d.imei2 != '' AND d.imei2 LIKE ?) OR d.serial_number LIKE ? OR p.name LIKE ? OR p.brand LIKE ? OR p.model LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    where.push("d.status = ?");
    params.push(status);
  }
  if (productId) {
    where.push("d.product_id = ?");
    params.push(productId);
  }
  const rows = db.prepare(
    `SELECT d.*, p.name AS product_name, p.barcode, p.brand, p.model,
              c.name AS customer_name, s.name AS supplier_name,
              sa.invoice_no AS sale_invoice_no
       FROM phone_devices d
       JOIN products p ON p.id = d.product_id
       LEFT JOIN customers c ON c.id = d.customer_id
       LEFT JOIN suppliers s ON s.id = d.supplier_id
       LEFT JOIN sales sa ON sa.id = d.sale_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY d.id DESC
       LIMIT 500`
  ).all(...params);
  res.json(rows);
});
catalogRouter.post("/devices", requireAuth, requirePerm("inventory.manage"), (req, res) => {
  const b = req.body || {};
  const productId = Number(b.product_id);
  const imei = String(b.imei || "").trim();
  const imei2 = String(b.imei2 || "").trim();
  if (!productId || !imei) {
    res.status(400).json({ error: "Product and IMEI1 are required." });
    return;
  }
  if (imei2 && imei2.toLowerCase() === imei.toLowerCase()) {
    res.status(400).json({ error: "IMEI1 and IMEI2 must be different." });
    return;
  }
  try {
    const created = withTransaction((tx) => {
      const product = tx.prepare("SELECT * FROM products WHERE id = ?").get(productId);
      if (!product) throw new Error("Product not found.");
      const dup = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(imei, imei);
      if (dup) throw new Error("Duplicate IMEI1: this device is already registered.");
      if (imei2) {
        const dup2 = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(imei2, imei2);
        if (dup2) throw new Error("Duplicate IMEI2: this IMEI is already registered.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const devicePurchasePrice = b.purchase_price !== void 0 && b.purchase_price !== "" ? round2(b.purchase_price) : round2(product.purchase_price);
      const info = tx.prepare(
        `INSERT INTO phone_devices
           (product_id, imei, imei2, serial_number, color, storage, ram, purchase_price, selling_price,
            supplier_id, warranty_months, purchase_date, status, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_stock', ?, ?)`
      ).run(
        productId,
        imei,
        imei2,
        String(b.serial_number || "").trim(),
        String(b.color || product.color || "").trim(),
        String(b.storage || product.storage || "").trim(),
        String(b.ram || product.ram || "").trim(),
        devicePurchasePrice,
        b.selling_price !== void 0 && b.selling_price !== "" ? round2(b.selling_price) : round2(product.selling_price),
        b.supplier_id ? Number(b.supplier_id) : null,
        b.warranty_months !== void 0 && b.warranty_months !== "" ? Math.max(0, Number(b.warranty_months) || 0) : Number(product.warranty_months) || 0,
        String(b.purchase_date || now.slice(0, 10)),
        String(b.notes || "").trim(),
        now
      );
      const deviceId = Number(info.lastInsertRowid);
      const newQty = round2(product.quantity + 1);
      tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(newQty, now, productId);
      tx.prepare(
        `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
         VALUES ('product', ?, 'adjustment', ?, 1, 1, ?, ?)`
      ).run(productId, deviceId, devicePurchasePrice, now);
      tx.prepare(
        `INSERT INTO inventory_movements
         (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
         VALUES ('product', ?, ?, 'adjustment_in', 1, ?, ?, ?, 'device', ?, ?, ?, ?)`
      ).run(
        productId,
        product.name,
        product.quantity,
        newQty,
        `Added phone IMEI: ${imei}`,
        deviceId,
        req.user?.id ?? null,
        req.user?.full_name || "",
        now
      );
      return tx.prepare("SELECT * FROM phone_devices WHERE id = ?").get(deviceId);
    });
    logActivity(req.user, "devices.create", "device", imei, `Registered IMEI ${imei}`);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to register IMEI" });
  }
});
catalogRouter.post("/opening-stock", requireAuth, (req, res) => {
  const canDo = hasPerm(req.user, "inventory.manage") || hasPerm(req.user, "inventory.adjust_stock") || hasPerm(req.user, "spare_parts.manage") || req.user?.role === "admin" || req.user?.role === "manager";
  if (!canDo) {
    res.status(403).json({ error: "Permission denied for opening stock." });
    return;
  }
  const b = req.body || {};
  const itemType = b.item_type === "spare_part" ? "spare_part" : "product";
  const idempotencyKey = String(b.idempotency_key || "").trim() || null;
  const qty = Math.max(0, round2(Number(b.quantity) || 0));
  const unitCost = Math.max(0, round2(Number(b.purchase_price ?? b.unit_cost) || 0));
  const sellingPrice = b.selling_price !== void 0 && b.selling_price !== "" ? Math.max(0, round2(b.selling_price)) : null;
  const notes = String(b.notes || "Opening stock").trim();
  const mode = b.mode === "existing" || !b.mode && b.item_id ? "existing" : "new";
  const imeis = Array.isArray(b.imei_list) ? b.imei_list.map((s) => String(s).trim()).filter(Boolean) : [];
  if (qty <= 0 && mode === "existing") {
    res.status(400).json({ error: "Opening stock quantity must be greater than zero." });
    return;
  }
  try {
    const result = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM opening_stock_entries WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("DUPLICATE_OPENING_STOCK");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let itemId;
      let itemName;
      let prevQty = 0;
      let newQty = qty;
      let batchId = null;
      if (mode === "existing") {
        itemId = Number(b.item_id);
        if (!itemId) throw new Error("Select an existing item.");
        if (itemType === "product") {
          const p = tx.prepare("SELECT * FROM products WHERE id = ?").get(itemId);
          if (!p) throw new Error("Product not found.");
          if (imeis.length > 0) {
            if (p.product_type !== "phone") throw new Error("IMEIs can only be added to phones.");
            if (new Set(imeis.map((v) => v.toLowerCase())).size !== imeis.length) {
              throw new Error("Duplicate IMEI in list.");
            }
            if (imeis.length !== qty) {
              throw new Error(`IMEI count (${imeis.length}) must match quantity (${qty}).`);
            }
          }
          itemName = p.name;
          prevQty = p.quantity;
          newQty = round2(p.quantity + qty);
          const effectiveCost = b.purchase_price !== void 0 && b.purchase_price !== "" ? unitCost : round2(p.purchase_price);
          const effectiveSell = sellingPrice !== null ? sellingPrice : round2(p.selling_price);
          tx.prepare("UPDATE products SET quantity = ?, selling_price = ?, updated_at = ? WHERE id = ?").run(
            newQty,
            effectiveSell,
            now,
            itemId
          );
          if (effectiveSell !== p.selling_price) {
            logActivity(req.user, "products.price_change", "product", itemId, `${itemName}: selling: ${p.selling_price} -> ${effectiveSell}`);
          }
          const bInfo = tx.prepare(
            `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
               VALUES ('product', ?, 'opening_stock', ?, ?, ?, ?, ?)`
          ).run(itemId, null, qty, qty, effectiveCost, now);
          batchId = Number(bInfo.lastInsertRowid);
          const imeiPairs = imeis.map((raw) => {
            const parts = raw.split(/[|/]+/).map((s) => s.trim()).filter(Boolean);
            return { imei: parts[0] || "", imei2: parts[1] || "" };
          });
          for (const pair of imeiPairs) {
            if (!pair.imei) continue;
            if (pair.imei2 && pair.imei2.toLowerCase() === pair.imei.toLowerCase()) {
              throw new Error(`IMEI1 and IMEI2 cannot be identical: ${pair.imei}`);
            }
            const dupImei = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(pair.imei, pair.imei);
            if (dupImei) throw new Error(`Duplicate IMEI: ${pair.imei}`);
            if (pair.imei2) {
              const dupImei2 = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(pair.imei2, pair.imei2);
              if (dupImei2) throw new Error(`Duplicate IMEI2: ${pair.imei2}`);
            }
            tx.prepare(
              `INSERT INTO phone_devices
               (product_id, imei, imei2, color, storage, ram, purchase_price, selling_price, warranty_months, purchase_date, status, notes, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_stock', ?, ?)`
            ).run(itemId, pair.imei, pair.imei2, p.color, p.storage, p.ram, effectiveCost, effectiveSell, p.warranty_months, now.slice(0, 10), "Opening stock", now);
          }
        } else {
          const sp = tx.prepare("SELECT * FROM spare_parts WHERE id = ?").get(itemId);
          if (!sp) throw new Error("Spare part not found.");
          itemName = sp.name;
          prevQty = sp.available_qty;
          newQty = round2(sp.available_qty + qty);
          const effectiveCost = b.purchase_price !== void 0 && b.purchase_price !== "" ? unitCost : round2(sp.purchase_price);
          const effectiveSell = sellingPrice !== null ? sellingPrice : round2(sp.selling_price);
          tx.prepare("UPDATE spare_parts SET available_qty = ?, selling_price = ?, updated_at = ? WHERE id = ?").run(
            newQty,
            effectiveSell,
            now,
            itemId
          );
          if (effectiveSell !== sp.selling_price) {
            logActivity(req.user, "spare_parts.price_change", "spare_part", itemId, `${itemName}: selling: ${sp.selling_price} -> ${effectiveSell}`);
          }
          const bInfo = tx.prepare(
            `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
               VALUES ('spare_part', ?, 'opening_stock', ?, ?, ?, ?, ?)`
          ).run(itemId, null, qty, qty, effectiveCost, now);
          batchId = Number(bInfo.lastInsertRowid);
        }
      } else {
        const name = String(b.name || "").trim();
        if (!name) throw new Error("Item name is required.");
        const barcodeFormat = ["EAN13", "EAN8", "CODE128"].includes(String(b.barcode_format || "").toUpperCase()) ? String(b.barcode_format).toUpperCase() : "CODE128";
        const requestedBarcode = String(b.barcode || "").trim();
        if (requestedBarcode && isBarcodeTaken(requestedBarcode)) {
          throw new Error("BARCODE_DUPLICATE");
        }
        const barcode = requestedBarcode || generateBarcode(barcodeFormat);
        const sku = generateSku(itemType === "spare_part" ? "PRT" : "PRD");
        itemName = name;
        if (itemType === "product") {
          const validTypes = ["phone", "accessory", "general", "charger", "cable", "battery", "screen", "other"];
          const productType = b.item_type === "accessory" ? "accessory" : validTypes.includes(b.product_type) ? String(b.product_type) : "phone";
          const isPhone = productType === "phone";
          const isAccessory = productType === "accessory";
          const brand = isPhone ? String(b.brand || "").trim() : "";
          const model = isPhone ? String(b.model || "").trim() : "";
          if (isPhone && !brand) {
            throw new Error("Phone brand is required.");
          }
          if (imeis.length > 0) {
            if (!isPhone) throw new Error("IMEIs can only be added to phones.");
            const flatImeis = [];
            for (const raw of imeis) {
              const parts = raw.split(/[|/]+/).map((s) => s.trim()).filter(Boolean);
              if (parts[0]) flatImeis.push(parts[0].toLowerCase());
              if (parts[1]) flatImeis.push(parts[1].toLowerCase());
            }
            if (new Set(flatImeis).size !== flatImeis.length) {
              throw new Error("Duplicate IMEI in list.");
            }
            if (imeis.length !== qty) {
              throw new Error(`IMEI count (${imeis.length}) must match quantity (${qty}).`);
            }
          }
          const ram = isPhone ? String(b.ram || "").trim() : "";
          const storage = isPhone ? String(b.storage || "").trim() : "";
          const color = isPhone ? String(b.color || "").trim() : "";
          const info = tx.prepare(
            `INSERT INTO products
               (sku, barcode, barcode_format, name, category_id, brand, model, ram, storage, color, description,
                product_type, purchase_price, selling_price, quantity, min_stock, max_stock,
                supplier_id, image_url, status, shelf_location, warranty_months, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, 0, 0, NULL, '', 'active', '', ?, ?, ?)`
          ).run(
            sku,
            barcode,
            barcodeFormat,
            name,
            b.category_id ? Number(b.category_id) : null,
            brand,
            model,
            ram,
            storage,
            color,
            productType,
            unitCost,
            sellingPrice ?? 0,
            qty,
            isAccessory ? 0 : Math.max(0, Number(b.warranty_months) || 0),
            now,
            now
          );
          itemId = Number(info.lastInsertRowid);
          if (qty > 0) {
            const bInfo = tx.prepare(
              `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
                 VALUES ('product', ?, 'opening_stock', ?, ?, ?, ?, ?)`
            ).run(itemId, null, qty, qty, unitCost, now);
            batchId = Number(bInfo.lastInsertRowid);
          }
          for (const raw of imeis) {
            const parts = raw.split(/[|/]+/).map((s) => s.trim()).filter(Boolean);
            const imei1 = parts[0] || "";
            const imei2 = parts[1] || "";
            if (!imei1) continue;
            const dupImei = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(imei1, imei1);
            if (dupImei) throw new Error(`Duplicate IMEI: ${imei1}`);
            if (imei2) {
              const dupImei2 = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(imei2, imei2);
              if (dupImei2) throw new Error(`Duplicate IMEI2: ${imei2}`);
            }
            tx.prepare(
              `INSERT INTO phone_devices
               (product_id, imei, imei2, color, storage, ram, purchase_price, selling_price, warranty_months, purchase_date, status, notes, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_stock', ?, ?)`
            ).run(
              itemId,
              imei1,
              imei2,
              color,
              storage,
              ram,
              unitCost,
              sellingPrice ?? 0,
              Math.max(0, Number(b.warranty_months) || 0),
              now.slice(0, 10),
              "Opening stock",
              now
            );
          }
        } else {
          const info = tx.prepare(
            `INSERT INTO spare_parts
               (sku, barcode, barcode_format, name, category_id, compatible_brand, compatible_model, quality,
                color, purchase_price, selling_price, available_qty, reserved_qty, damaged_qty, min_stock,
                supplier_id, shelf_location, notes, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 0, 0, 0, NULL, '', ?, ?, ?)`
          ).run(
            sku,
            barcode,
            barcodeFormat,
            name,
            b.category_id ? Number(b.category_id) : null,
            String(b.brand || b.compatible_brand || "").trim(),
            String(b.model || b.compatible_model || "").trim(),
            ["original", "oem", "compatible", "refurbished", "used"].includes(b.quality) ? b.quality : "original",
            unitCost,
            sellingPrice ?? 0,
            qty,
            notes,
            now,
            now
          );
          itemId = Number(info.lastInsertRowid);
          if (qty > 0) {
            const bInfo = tx.prepare(
              `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
                 VALUES ('spare_part', ?, 'opening_stock', ?, ?, ?, ?, ?)`
            ).run(itemId, null, qty, qty, unitCost, now);
            batchId = Number(bInfo.lastInsertRowid);
          }
        }
      }
      const entryInfo = tx.prepare(
        `INSERT INTO opening_stock_entries
           (idempotency_key, item_type, item_id, quantity, unit_cost, user_id, user_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        idempotencyKey,
        itemType,
        itemId,
        qty,
        unitCost,
        req.user?.id ?? null,
        req.user?.full_name || "",
        now
      );
      const entryId = Number(entryInfo.lastInsertRowid);
      if (batchId) {
        tx.prepare("UPDATE stock_batches SET source_id = ? WHERE id = ?").run(entryId, batchId);
      }
      if (qty > 0) {
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES (?, ?, ?, 'opening_stock', ?, ?, ?, ?, 'opening_stock', ?, ?, ?, ?)`
        ).run(
          itemType,
          itemId,
          itemName,
          qty,
          prevQty,
          newQty,
          notes || "Opening stock entry",
          entryId,
          req.user?.id ?? null,
          req.user?.full_name || "",
          now
        );
      }
      const table = itemType === "spare_part" ? "spare_parts" : "products";
      return {
        entry: tx.prepare("SELECT * FROM opening_stock_entries WHERE id = ?").get(entryId),
        item: tx.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(itemId)
      };
    });
    logActivity(
      req.user,
      "opening_stock.create",
      itemType,
      result.item.id,
      `+${qty} ${result.item.name}`
    );
    res.status(201).json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Opening stock failed";
    if (msg === "BARCODE_DUPLICATE" || /UNIQUE|Duplicate barcode/i.test(msg)) {
      res.status(409).json({ error: "Barcode already assigned to another item." });
      return;
    }
    if (msg === "DUPLICATE_OPENING_STOCK") {
      res.status(409).json({ error: "This opening stock entry was already recorded." });
      return;
    }
    res.status(400).json({ error: msg });
  }
});
catalogRouter.get("/spare-parts", requireAuth, requirePerm("spare_parts.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const quality = String(req.query.quality || "").trim();
  const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
  const brand = String(req.query.brand || "").trim();
  const stockFilter = String(req.query.stock_filter || "").trim();
  const where = [];
  const params = [];
  if (q) {
    where.push(
      "(sp.name LIKE ? OR sp.barcode LIKE ? OR sp.compatible_brand LIKE ? OR sp.compatible_model LIKE ? OR c.name LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (categoryId) {
    where.push("sp.category_id = ?");
    params.push(categoryId);
  }
  if (brand) {
    where.push("sp.compatible_brand = ? COLLATE NOCASE");
    params.push(brand);
  }
  if (quality && ["original", "oem", "compatible", "refurbished", "used"].includes(quality)) {
    where.push("sp.quality = ?");
    params.push(quality);
  }
  if (stockFilter === "low") {
    where.push("sp.available_qty > 0 AND sp.available_qty <= sp.min_stock");
  } else if (stockFilter === "out") {
    where.push("sp.available_qty <= 0");
  }
  const rows = db.prepare(
    `SELECT sp.*, c.name AS category_name, s.name AS supplier_name,
              (SELECT COUNT(*) FROM stock_batches sb WHERE sb.item_type = 'spare_part' AND sb.item_id = sp.id AND sb.remaining_qty > 0) AS batch_count,
              (SELECT MIN(sb.unit_cost) FROM stock_batches sb WHERE sb.item_type = 'spare_part' AND sb.item_id = sp.id AND sb.remaining_qty > 0) AS batch_min_cost,
              (SELECT MAX(sb.unit_cost) FROM stock_batches sb WHERE sb.item_type = 'spare_part' AND sb.item_id = sp.id AND sb.remaining_qty > 0) AS batch_max_cost,
              (SELECT ROUND(SUM(sb.remaining_qty * sb.unit_cost) / NULLIF(SUM(sb.remaining_qty), 0), 2) FROM stock_batches sb WHERE sb.item_type = 'spare_part' AND sb.item_id = sp.id AND sb.remaining_qty > 0) AS batch_avg_cost
       FROM spare_parts sp
       LEFT JOIN categories c ON c.id = sp.category_id
       LEFT JOIN suppliers s ON s.id = sp.supplier_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY sp.updated_at DESC, sp.id DESC
       LIMIT 500`
  ).all(...params);
  const canSeeCost = hasPerm(req.user, "inventory.edit_cost") || hasPerm(req.user, "reports.profit") || req.user?.role === "admin" || req.user?.role === "manager" || req.user?.role === "technician";
  res.json(
    canSeeCost ? rows : rows.map((r) => ({ ...r, purchase_price: 0, batch_min_cost: null, batch_max_cost: null, batch_avg_cost: null }))
  );
});
catalogRouter.post("/spare-parts", requireAuth, requirePerm("spare_parts.manage"), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) {
    res.status(400).json({ error: "Part name is required." });
    return;
  }
  const barcodeFormat = ["EAN13", "EAN8", "CODE128"].includes(String(b.barcode_format || "").toUpperCase()) ? String(b.barcode_format).toUpperCase() : "CODE128";
  const sku = String(b.sku || "").trim() || generateSku("PRT");
  const requestedBarcode = String(b.barcode || "").trim();
  if (requestedBarcode && isBarcodeTaken(requestedBarcode)) {
    res.status(409).json({ error: "Barcode already assigned to another item." });
    return;
  }
  const barcode = requestedBarcode || generateBarcode(barcodeFormat);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const avail = Math.max(0, round2(b.available_qty || 0));
  const damaged = Math.max(0, round2(b.damaged_qty || 0));
  const purchasePrice = Math.max(0, round2(b.purchase_price || 0));
  try {
    const id = withTransaction((tx) => {
      const info = tx.prepare(
        `INSERT INTO spare_parts
           (sku, barcode, barcode_format, name, category_id, compatible_brand, compatible_model, quality,
            color, purchase_price, selling_price, available_qty, reserved_qty, damaged_qty, min_stock,
            supplier_id, shelf_location, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        sku,
        barcode,
        barcodeFormat,
        name,
        b.category_id ? Number(b.category_id) : null,
        String(b.compatible_brand || "").trim(),
        String(b.compatible_model || "").trim(),
        ["original", "oem", "compatible", "refurbished", "used"].includes(b.quality) ? b.quality : "original",
        String(b.color || "").trim(),
        purchasePrice,
        Math.max(0, round2(b.selling_price || 0)),
        avail,
        damaged,
        round2(b.min_stock || 0),
        b.supplier_id ? Number(b.supplier_id) : null,
        String(b.shelf_location || "").trim(),
        String(b.notes || "").trim(),
        now,
        now
      );
      const partId = Number(info.lastInsertRowid);
      if (avail > 0) {
        tx.prepare(
          `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
           VALUES ('spare_part', ?, 'opening_stock', ?, ?, ?, ?, ?)`
        ).run(partId, partId, avail, avail, purchasePrice, now);
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('spare_part', ?, ?, 'opening_stock', ?, 0, ?, 'Initial spare part stock', 'spare_part', ?, ?, ?, ?)`
        ).run(partId, name, avail, avail, partId, req.user?.id ?? null, req.user?.full_name || "", now);
      }
      return partId;
    });
    logActivity(req.user, "spare_parts.create", "spare_part", id, `Created ${name}`);
    res.status(201).json(getDb().prepare("SELECT * FROM spare_parts WHERE id = ?").get(id));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create spare part";
    if (/UNIQUE|Duplicate barcode/i.test(msg)) {
      res.status(409).json({ error: "Barcode already assigned to another item." });
      return;
    }
    res.status(400).json({ error: msg });
  }
});
catalogRouter.put("/spare-parts/:id", requireAuth, requirePerm("spare_parts.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM spare_parts WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Spare part not found." });
    return;
  }
  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  const sku = String(b.sku ?? existing.sku).trim() || String(existing.sku) || generateSku("PRT");
  const barcode = String(b.barcode ?? existing.barcode).trim();
  if (!name) {
    res.status(400).json({ error: "Part name is required." });
    return;
  }
  if (!barcode) {
    res.status(400).json({ error: "Barcode cannot be empty." });
    return;
  }
  if (barcode.toLowerCase() !== String(existing.barcode).toLowerCase()) {
    if (isBarcodeTaken(barcode, "spare_parts", id)) {
      res.status(409).json({ error: "Barcode already assigned to another item." });
      return;
    }
  }
  const oldPurchasePrice = round2(Number(existing.purchase_price) || 0);
  const oldSellingPrice = round2(Number(existing.selling_price) || 0);
  const newPurchasePrice = Math.max(0, round2(b.purchase_price ?? existing.purchase_price));
  const newSellingPrice = Math.max(0, round2(b.selling_price ?? existing.selling_price));
  try {
    db.prepare(
      `UPDATE spare_parts SET
        sku = ?, barcode = ?, barcode_format = ?, name = ?, category_id = ?, compatible_brand = ?,
        compatible_model = ?, quality = ?, color = ?, purchase_price = ?, selling_price = ?,
        min_stock = ?, supplier_id = ?, shelf_location = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      sku,
      barcode,
      ["EAN13", "EAN8", "CODE128"].includes(String(b.barcode_format || existing.barcode_format).toUpperCase()) ? String(b.barcode_format || existing.barcode_format).toUpperCase() : "CODE128",
      name,
      b.category_id !== void 0 ? b.category_id ? Number(b.category_id) : null : existing.category_id,
      String(b.compatible_brand ?? existing.compatible_brand).trim(),
      String(b.compatible_model ?? existing.compatible_model).trim(),
      ["original", "oem", "compatible", "refurbished", "used"].includes(String(b.quality ?? existing.quality)) ? String(b.quality ?? existing.quality) : "original",
      String(b.color ?? existing.color).trim(),
      newPurchasePrice,
      newSellingPrice,
      round2(b.min_stock ?? existing.min_stock),
      b.supplier_id !== void 0 ? b.supplier_id ? Number(b.supplier_id) : null : existing.supplier_id,
      String(b.shelf_location ?? existing.shelf_location).trim(),
      String(b.notes ?? existing.notes).trim(),
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Update failed";
    if (/UNIQUE|Duplicate barcode/i.test(msg)) {
      res.status(409).json({ error: "Barcode already assigned to another item." });
      return;
    }
    res.status(400).json({ error: msg });
    return;
  }
  const priceChanges = [];
  if (newPurchasePrice !== oldPurchasePrice) priceChanges.push(`purchase: ${oldPurchasePrice} -> ${newPurchasePrice}`);
  if (newSellingPrice !== oldSellingPrice) priceChanges.push(`selling: ${oldSellingPrice} -> ${newSellingPrice}`);
  if (priceChanges.length > 0) {
    logActivity(req.user, "spare_parts.price_change", "spare_part", id, `${name}: ${priceChanges.join(", ")}`);
  } else {
    logActivity(req.user, "spare_parts.update", "spare_part", id, `Updated ${name}`);
  }
  res.json(db.prepare("SELECT * FROM spare_parts WHERE id = ?").get(id));
});
catalogRouter.post("/spare-parts/:id/price", requireAuth, (req, res) => {
  if (!hasPerm(req.user, "spare_parts.manage") && !hasPerm(req.user, "inventory.edit_cost") && req.user?.role !== "admin" && req.user?.role !== "manager") {
    res.status(403).json({ error: "Permission denied." });
    return;
  }
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT id, name, purchase_price, selling_price FROM spare_parts WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Spare part not found." });
    return;
  }
  const newPurchase = req.body?.purchase_price !== void 0 ? Math.max(0, round2(req.body.purchase_price)) : existing.purchase_price;
  const newSelling = req.body?.selling_price !== void 0 ? Math.max(0, round2(req.body.selling_price)) : existing.selling_price;
  db.prepare("UPDATE spare_parts SET purchase_price = ?, selling_price = ?, updated_at = ? WHERE id = ?").run(
    newPurchase,
    newSelling,
    (/* @__PURE__ */ new Date()).toISOString(),
    id
  );
  const changes = [];
  if (newPurchase !== existing.purchase_price) changes.push(`purchase: ${existing.purchase_price} -> ${newPurchase}`);
  if (newSelling !== existing.selling_price) changes.push(`selling: ${existing.selling_price} -> ${newSelling}`);
  if (changes.length > 0) {
    logActivity(req.user, "spare_parts.price_change", "spare_part", id, `${existing.name}: ${changes.join(", ")}`);
  }
  res.json(db.prepare("SELECT * FROM spare_parts WHERE id = ?").get(id));
});
catalogRouter.post("/spare-parts/:id/adjust", requireAuth, requirePerm("spare_parts.manage"), (req, res) => {
  const id = Number(req.params.id);
  const movementType = String(req.body?.movement_type || "adjustment_in");
  const qty = round2(Math.abs(Number(req.body?.quantity) || 0));
  const reason = String(req.body?.reason || "").trim();
  if (!reason || qty <= 0) {
    res.status(400).json({ error: "Positive quantity and reason are required." });
    return;
  }
  try {
    const updated = withTransaction((tx) => {
      const sp = tx.prepare("SELECT * FROM spare_parts WHERE id = ?").get(id);
      if (!sp) throw new Error("Spare part not found.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let newAvail = sp.available_qty;
      let newDamaged = sp.damaged_qty;
      let delta = 0;
      if (movementType === "adjustment_in") {
        newAvail = round2(sp.available_qty + qty);
        delta = qty;
        tx.prepare(
          `INSERT INTO stock_batches (item_type, item_id, source_type, source_id, received_qty, remaining_qty, unit_cost, created_at)
           VALUES ('spare_part', ?, 'adjustment', ?, ?, ?, ?, ?)`
        ).run(id, id, qty, qty, round2(req.body?.unit_cost ?? sp.purchase_price), now);
      } else if (movementType === "damaged") {
        if (sp.available_qty < qty) throw new Error("Not enough available stock.");
        newAvail = round2(sp.available_qty - qty);
        newDamaged = round2(sp.damaged_qty + qty);
        delta = -qty;
      } else if (movementType === "lost" || movementType === "adjustment_out") {
        if (sp.available_qty < qty) throw new Error("Not enough available stock.");
        newAvail = round2(sp.available_qty - qty);
        delta = -qty;
      } else {
        throw new Error("Invalid adjustment type.");
      }
      if (delta < 0) {
        const batches = tx.prepare(
          `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = 'spare_part' AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
        ).all(id);
        const fifo = computeFifoConsumption(batches, Math.abs(delta), sp.purchase_price);
        for (const slice of fifo.slices) {
          tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?").run(
            slice.qty,
            slice.batch_id
          );
        }
      }
      tx.prepare(
        "UPDATE spare_parts SET available_qty = ?, damaged_qty = ?, updated_at = ? WHERE id = ?"
      ).run(newAvail, newDamaged, now, id);
      tx.prepare(
        `INSERT INTO inventory_movements
         (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
         VALUES ('spare_part', ?, ?, ?, ?, ?, ?, ?, 'spare_part_adjust', ?, ?, ?, ?)`
      ).run(id, sp.name, movementType, delta, sp.available_qty, newAvail, reason, id, req.user?.id ?? null, req.user?.full_name || "", now);
      return tx.prepare("SELECT * FROM spare_parts WHERE id = ?").get(id);
    });
    logActivity(req.user, "spare_parts.adjust", "spare_part", id, `${movementType}: ${reason}`);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Adjustment failed" });
  }
});
catalogRouter.get("/inventory/movements", requireAuth, (req, res) => {
  const db = getDb();
  const itemType = String(req.query.item_type || "");
  const itemId = req.query.item_id ? Number(req.query.item_id) : null;
  const where = [];
  const params = [];
  if (itemType && ["product", "spare_part"].includes(itemType)) {
    where.push("item_type = ?");
    params.push(itemType);
  }
  if (itemId) {
    where.push("item_id = ?");
    params.push(itemId);
  }
  const rows = db.prepare(
    `SELECT * FROM inventory_movements ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 300`
  ).all(...params);
  res.json(rows);
});

// server/routes/operations.ts
import { Router as Router3 } from "express";
var operationsRouter = Router3();
operationsRouter.get("/customers", requireAuth, requirePerm("customers.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const where = q ? "WHERE c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?" : "";
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  const rows = db.prepare(
    `SELECT c.*,
        (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.customer_id = c.id AND s.status != 'cancelled') AS total_sales,
        (SELECT COALESCE(SUM(s.remaining_balance), 0) FROM sales s WHERE s.customer_id = c.id AND s.status != 'cancelled') +
        (SELECT COALESCE(SUM(r.remaining_balance), 0) FROM repairs r WHERE r.customer_id = c.id AND r.status NOT IN ('cancelled','failed')) AS debt_balance,
        (SELECT COUNT(*) FROM repairs r WHERE r.customer_id = c.id) AS repair_count
       FROM customers c
       ${where}
       ORDER BY c.updated_at DESC, c.id DESC
       LIMIT 500`
  ).all(...params);
  res.json(rows);
});
operationsRouter.get("/customers/:id/profile", requireAuth, requirePerm("customers.view"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
  if (!customer) {
    res.status(404).json({ error: "Customer not found." });
    return;
  }
  res.json({
    customer,
    debtBalance: recomputeCustomerDebt(id),
    sales: db.prepare("SELECT * FROM sales WHERE customer_id = ? ORDER BY id DESC").all(id),
    repairs: db.prepare("SELECT * FROM repairs WHERE customer_id = ? ORDER BY id DESC").all(id),
    warranties: db.prepare("SELECT * FROM warranties WHERE customer_id = ? ORDER BY id DESC").all(id),
    returns: db.prepare("SELECT * FROM returns WHERE customer_id = ? ORDER BY id DESC").all(id),
    payments: db.prepare("SELECT * FROM payments WHERE party_type = 'customer' AND party_id = ? ORDER BY id DESC").all(id)
  });
});
operationsRouter.post("/customers", requireAuth, requirePerm("customers.manage"), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) {
    res.status(400).json({ error: "Customer name is required." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  const info = db.prepare(
    "INSERT INTO customers (name, phone, address, email, notes, store_credit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)"
  ).run(
    name,
    String(b.phone || "").trim(),
    String(b.address || "").trim(),
    String(b.email || "").trim(),
    String(b.notes || "").trim(),
    now,
    now
  );
  logActivity(req.user, "customers.create", "customer", Number(info.lastInsertRowid), name);
  res.status(201).json(db.prepare("SELECT * FROM customers WHERE id = ?").get(Number(info.lastInsertRowid)));
});
operationsRouter.put("/customers/:id", requireAuth, requirePerm("customers.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Customer not found." });
    return;
  }
  const b = req.body || {};
  db.prepare(
    "UPDATE customers SET name = ?, phone = ?, address = ?, email = ?, notes = ?, updated_at = ? WHERE id = ?"
  ).run(
    String(b.name ?? existing.name).trim(),
    String(b.phone ?? existing.phone).trim(),
    String(b.address ?? existing.address).trim(),
    String(b.email ?? existing.email).trim(),
    String(b.notes ?? existing.notes).trim(),
    (/* @__PURE__ */ new Date()).toISOString(),
    id
  );
  res.json(db.prepare("SELECT * FROM customers WHERE id = ?").get(id));
});
operationsRouter.delete("/customers/:id", requireAuth, requirePerm("customers.manage"), (req, res) => {
  getDb().prepare("DELETE FROM customers WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});
operationsRouter.get("/suppliers", requireAuth, requirePerm("suppliers.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const where = q ? "WHERE s.name LIKE ? OR s.company LIKE ? OR s.phone LIKE ?" : "";
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  const rows = db.prepare(
    `SELECT s.*,
        (SELECT COALESCE(SUM(p.total), 0) FROM purchases p WHERE p.supplier_id = s.id AND p.status != 'cancelled') AS total_purchases,
        (SELECT COALESCE(SUM(p.remaining_balance), 0) FROM purchases p WHERE p.supplier_id = s.id AND p.status != 'cancelled') AS debt_balance
       FROM suppliers s
       ${where}
       ORDER BY s.updated_at DESC, s.id DESC
       LIMIT 500`
  ).all(...params);
  res.json(rows);
});
operationsRouter.get("/suppliers/:id/profile", requireAuth, requirePerm("suppliers.view"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const supplier = db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id);
  if (!supplier) {
    res.status(404).json({ error: "Supplier not found." });
    return;
  }
  res.json({
    supplier,
    debtBalance: recomputeSupplierDebt(id),
    purchases: db.prepare("SELECT * FROM purchases WHERE supplier_id = ? ORDER BY id DESC").all(id),
    payments: db.prepare("SELECT * FROM payments WHERE party_type = 'supplier' AND party_id = ? ORDER BY id DESC").all(id)
  });
});
operationsRouter.post("/suppliers", requireAuth, requirePerm("suppliers.manage"), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  if (!name) {
    res.status(400).json({ error: "Supplier name is required." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  const info = db.prepare(
    "INSERT INTO suppliers (name, company, phone, address, email, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    name,
    String(b.company || "").trim(),
    String(b.phone || "").trim(),
    String(b.address || "").trim(),
    String(b.email || "").trim(),
    String(b.notes || "").trim(),
    now,
    now
  );
  logActivity(req.user, "suppliers.create", "supplier", Number(info.lastInsertRowid), name);
  res.status(201).json(db.prepare("SELECT * FROM suppliers WHERE id = ?").get(Number(info.lastInsertRowid)));
});
operationsRouter.put("/suppliers/:id", requireAuth, requirePerm("suppliers.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Supplier not found." });
    return;
  }
  const b = req.body || {};
  db.prepare(
    "UPDATE suppliers SET name = ?, company = ?, phone = ?, address = ?, email = ?, notes = ?, updated_at = ? WHERE id = ?"
  ).run(
    String(b.name ?? existing.name).trim(),
    String(b.company ?? existing.company).trim(),
    String(b.phone ?? existing.phone).trim(),
    String(b.address ?? existing.address).trim(),
    String(b.email ?? existing.email).trim(),
    String(b.notes ?? existing.notes).trim(),
    (/* @__PURE__ */ new Date()).toISOString(),
    id
  );
  res.json(db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id));
});
operationsRouter.delete("/suppliers/:id", requireAuth, requirePerm("suppliers.manage"), (req, res) => {
  getDb().prepare("DELETE FROM suppliers WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});
operationsRouter.get("/sales", requireAuth, requirePerm("sales.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const status = String(req.query.status || "").trim();
  const where = [];
  const params = [];
  if (q) {
    where.push("(invoice_no LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (status) {
    where.push("payment_status = ?");
    params.push(status);
  }
  const rows = db.prepare(
    `SELECT * FROM sales ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 300`
  ).all(...params);
  res.json(rows);
});
operationsRouter.get("/sales/:id", requireAuth, requirePerm("sales.view"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const sale = db.prepare("SELECT * FROM sales WHERE id = ?").get(id);
  if (!sale) {
    res.status(404).json({ error: "Sale not found." });
    return;
  }
  const items = db.prepare(
    `SELECT si.*, p.product_type, p.brand, p.model, p.ram, p.storage, p.color, c.name AS category_name
       FROM sale_items si
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE si.sale_id = ?`
  ).all(id);
  const payments = db.prepare("SELECT * FROM payments WHERE reference_type = 'sale' AND reference_id = ? ORDER BY id ASC").all(id);
  res.json({ sale, items, payments });
});
operationsRouter.post("/sales", requireAuth, requirePerm("pos.use"), (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: "At least one item is required for a sale." });
    return;
  }
  const settings = getAllSettings();
  const allowNegative = Boolean(settings.allow_negative_stock);
  const configuredTaxRate = settings.tax_enabled ? Number(settings.tax_rate) || 0 : 0;
  const taxRate = b.tax_rate !== void 0 ? Math.max(0, Number(b.tax_rate) || 0) : configuredTaxRate;
  const saleDiscount = Math.max(0, round2(b.sale_discount || 0));
  const rawPayments = Array.isArray(b.payments) ? b.payments : [];
  try {
    const result = withTransaction((tx) => {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const invoiceNo = nextDocNo("sale", String(settings.invoice_prefix || "INV"));
      let customerId = b.customer_id ? Number(b.customer_id) : null;
      let customerName = "Walk-in Customer";
      let customerPhone = "";
      if (customerId) {
        const cust = tx.prepare("SELECT * FROM customers WHERE id = ?").get(customerId);
        if (!cust) throw new Error("Selected customer not found.");
        customerName = cust.name;
        customerPhone = cust.phone;
      }
      let subtotal = 0;
      let itemDiscountTotal = 0;
      const preparedItems = [];
      for (const raw of items) {
        const qty = round2(Number(raw.quantity) || 0);
        if (qty <= 0) throw new Error("Item quantity must be greater than zero.");
        const product = tx.prepare("SELECT * FROM products WHERE id = ?").get(Number(raw.product_id));
        if (!product) throw new Error("Product not found in inventory.");
        let deviceId = raw.device_id ? Number(raw.device_id) : null;
        let imei = String(raw.imei || "").trim();
        let unitCost = product.purchase_price;
        let warrantyMonths = Number(raw.warranty_months ?? product.warranty_months) || 0;
        if (deviceId) {
          const device = tx.prepare("SELECT * FROM phone_devices WHERE id = ? AND product_id = ?").get(deviceId, product.id);
          if (!device || device.status !== "in_stock") {
            throw new Error(`Device IMEI is not available in stock.`);
          }
          if (qty !== 1) throw new Error("IMEI-tracked phone line must have quantity 1.");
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
          new_qty: newQty
        });
      }
      const taxableBase = Math.max(0, round2(subtotal - itemDiscountTotal - saleDiscount));
      const taxAmount = round2(taxableBase * taxRate / 100);
      const total = round2(taxableBase + taxAmount);
      let paidAmount = 0;
      const validPayments = rawPayments.map((p) => ({
        amount: Math.max(0, round2(p.amount || 0)),
        method: ["cash", "card", "transfer", "store_credit", "other"].includes(String(p.method)) ? String(p.method) : "cash",
        notes: String(p.notes || "").trim()
      })).filter((p) => p.amount > 0);
      for (const p of validPayments) {
        paidAmount = round2(paidAmount + p.amount);
      }
      if (paidAmount > total && !b.allow_overpay) {
        const excess = round2(paidAmount - total);
        if (validPayments.length > 0) {
          const last = validPayments[validPayments.length - 1];
          last.amount = Math.max(0, round2(last.amount - excess));
        }
        paidAmount = total;
      }
      const remainingBalance = Math.max(0, round2(total - paidAmount));
      if (remainingBalance > 0 && !customerId) {
        throw new Error("Select a customer for partial or credit sales.");
      }
      const paymentStatus = remainingBalance === 0 ? "paid" : paidAmount > 0 ? "partial" : "credit";
      const saleInfo = tx.prepare(
        `INSERT INTO sales
           (invoice_no, customer_id, customer_name, customer_phone, subtotal, item_discount_total, sale_discount,
            tax_rate, tax_amount, total, paid_amount, remaining_balance, payment_status, status, notes, user_id, cashier_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
      ).run(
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
        String(b.notes || "").trim(),
        req.user?.id ?? null,
        req.user?.full_name || req.user?.username || "",
        now
      );
      const saleId = Number(saleInfo.lastInsertRowid);
      for (const item of preparedItems) {
        const availableBatches = tx.prepare(
          `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = 'product' AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
        ).all(item.product_id);
        const fifo = computeFifoConsumption(
          availableBatches,
          item.quantity,
          item.cost_price
        );
        const effectiveCostPrice = item.device_id && item.cost_price > 0 ? item.cost_price : availableBatches.length > 0 ? fifo.unit_cost : item.cost_price;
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
        for (const slice of fifo.slices) {
          tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?").run(
            slice.qty,
            slice.batch_id
          );
          tx.prepare(
            `INSERT INTO sale_item_batch_consumptions (sale_item_id, batch_id, qty, unit_cost)
             VALUES (?, ?, ?, ?)`
          ).run(saleItemId, slice.batch_id, slice.qty, slice.unit_cost);
        }
        const currentP = tx.prepare("SELECT quantity FROM products WHERE id = ?").get(item.product_id);
        const freshNewQty = round2(currentP.quantity - item.quantity);
        if (!allowNegative && freshNewQty < 0) {
          throw new Error(`Insufficient stock for "${item.product_name}".`);
        }
        tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(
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
          req.user?.full_name || "",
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
            (new Date(endDate).getTime() - new Date(now).getTime()) / (1e3 * 60 * 60 * 24)
          );
          tx.prepare(
            `INSERT INTO warranties
             (warranty_no, type, source_type, source_id, source_no, customer_id, customer_name, customer_phone,
              item_name, imei, start_date, end_date, duration_days, status, notes, created_at)
             VALUES (?, 'product', 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '', ?)`
          ).run(
            nextDocNo("warranty", "WRN"),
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
      const splitGroup = validPayments.length > 1 ? `SPL-${invoiceNo}` : "";
      for (const p of validPayments) {
        if (p.amount <= 0) continue;
        if (p.method === "store_credit") {
          if (!customerId) throw new Error("Customer required for store credit payment.");
          const c = tx.prepare("SELECT store_credit FROM customers WHERE id = ?").get(customerId);
          if (c.store_credit < p.amount) {
            throw new Error(`Insufficient store credit. Available: ${c.store_credit}`);
          }
          tx.prepare("UPDATE customers SET store_credit = ROUND(store_credit - ?, 2) WHERE id = ?").run(
            p.amount,
            customerId
          );
        }
        const payNo = nextDocNo("payment", "PAY");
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
          req.user?.full_name || "",
          now
        );
        if (p.method === "cash") {
          recordCashMovement({
            type: "sale",
            amount: p.amount,
            direction: "in",
            description: `Cash Sale ${invoiceNo} (${customerName})`,
            referenceType: "sale",
            referenceId: saleId,
            userId: req.user?.id,
            userName: req.user?.full_name || ""
          });
        }
      }
      return {
        sale: tx.prepare("SELECT * FROM sales WHERE id = ?").get(saleId),
        items: tx.prepare("SELECT * FROM sale_items WHERE sale_id = ?").all(saleId),
        payments: tx.prepare("SELECT * FROM payments WHERE reference_type = 'sale' AND reference_id = ?").all(saleId)
      };
    });
    logActivity(req.user, "sales.create", "sale", result.sale.invoice_no);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Checkout failed" });
  }
});
operationsRouter.post("/sales/:id/cancel", requireAuth, requirePerm("sales.cancel"), (req, res) => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || "Cancelled by authorized user").trim();
  try {
    withTransaction((tx) => {
      const sale = tx.prepare("SELECT * FROM sales WHERE id = ?").get(id);
      if (!sale) throw new Error("Sale not found.");
      if (sale.status === "cancelled") throw new Error("Sale is already cancelled.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const items = tx.prepare("SELECT * FROM sale_items WHERE sale_id = ?").all(id);
      for (const item of items) {
        const remainingToRestore = round2(item.quantity - item.returned_qty);
        if (remainingToRestore > 0) {
          const p = tx.prepare("SELECT quantity FROM products WHERE id = ?").get(item.product_id);
          const newQty = round2(p.quantity + remainingToRestore);
          tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(
            newQty,
            now,
            item.product_id
          );
          const consumptions = tx.prepare(
            `SELECT id, batch_id, qty, unit_cost FROM sale_item_batch_consumptions
               WHERE sale_item_id = ? ORDER BY id DESC`
          ).all(item.id);
          let leftToRestore = remainingToRestore;
          for (const c of consumptions) {
            if (leftToRestore <= 0) break;
            const take = Math.min(leftToRestore, c.qty);
            tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty + ?, 2) WHERE id = ?").run(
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
            req.user?.full_name || "",
            now
          );
        }
        if (item.device_id) {
          tx.prepare(
            "UPDATE phone_devices SET status = 'in_stock', sale_id = NULL, customer_id = NULL, sale_date = '' WHERE id = ?"
          ).run(item.device_id);
        }
      }
      const cashPaid = tx.prepare(
        "SELECT COALESCE(SUM(amount), 0) AS amt FROM payments WHERE reference_type = 'sale' AND reference_id = ? AND method = 'cash'"
      ).get(id);
      const alreadyRefundedCash = tx.prepare(
        "SELECT COALESCE(SUM(total_refund), 0) AS amt FROM returns WHERE original_sale_id = ? AND refund_method = 'cash'"
      ).get(id);
      const netCashRefund = Math.max(0, round2((cashPaid.amt || 0) - (alreadyRefundedCash.amt || 0)));
      if (netCashRefund > 0) {
        recordCashMovement({
          type: "refund",
          amount: netCashRefund,
          direction: "out",
          description: `Sale Cancellation Refund ${sale.invoice_no}`,
          referenceType: "sale",
          referenceId: id,
          userId: req.user?.id,
          userName: req.user?.full_name || ""
        });
      }
      if (sale.customer_id) {
        const creditPaid = tx.prepare(
          "SELECT COALESCE(SUM(amount), 0) AS amt FROM payments WHERE reference_type = 'sale' AND reference_id = ? AND method = 'store_credit'"
        ).get(id);
        const alreadyRefundedCredit = tx.prepare(
          "SELECT COALESCE(SUM(total_refund), 0) AS amt FROM returns WHERE original_sale_id = ? AND refund_method = 'store_credit'"
        ).get(id);
        const netCreditRefund = Math.max(0, round2((creditPaid.amt || 0) - (alreadyRefundedCredit.amt || 0)));
        if (netCreditRefund > 0) {
          tx.prepare("UPDATE customers SET store_credit = ROUND(store_credit + ?, 2) WHERE id = ?").run(
            netCreditRefund,
            sale.customer_id
          );
        }
      }
      tx.prepare(
        "UPDATE sales SET status = 'cancelled', payment_status = 'cancelled', remaining_balance = 0, notes = notes || ? WHERE id = ?"
      ).run(`
[CANCELLED] ${reason}`, id);
      tx.prepare("UPDATE warranties SET status = 'void' WHERE source_type = 'sale' AND source_id = ?").run(id);
    });
    logActivity(req.user, "sales.cancel", "sale", id, reason);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Cancellation failed" });
  }
});
operationsRouter.get("/purchases", requireAuth, requirePerm("purchases.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const where = q ? "WHERE invoice_no LIKE ? OR supplier_name LIKE ?" : "";
  const params = q ? [`%${q}%`, `%${q}%`] : [];
  const rows = db.prepare(`SELECT * FROM purchases ${where} ORDER BY id DESC LIMIT 300`).all(...params);
  res.json(rows);
});
operationsRouter.get("/purchases/:id", requireAuth, requirePerm("purchases.view"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const purchase = db.prepare("SELECT * FROM purchases WHERE id = ?").get(id);
  if (!purchase) {
    res.status(404).json({ error: "Purchase not found." });
    return;
  }
  const items = db.prepare(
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
  ).all(id);
  res.json({
    purchase,
    items,
    payments: db.prepare("SELECT * FROM payments WHERE reference_type = 'purchase' AND reference_id = ?").all(id)
  });
});
operationsRouter.post("/purchases", requireAuth, requirePerm("purchases.manage"), (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: "At least one purchase item is required." });
    return;
  }
  try {
    const result = withTransaction((tx) => {
      const settings = getAllSettings();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const invoiceNo = String(b.invoice_no || "").trim() || nextDocNo("purchase", String(settings.purchase_prefix || "PUR"));
      const supplierId = b.supplier_id ? Number(b.supplier_id) : null;
      let supplierName = String(b.supplier_name || "").trim();
      if (supplierId) {
        const s = tx.prepare("SELECT name FROM suppliers WHERE id = ?").get(supplierId);
        if (s) supplierName = s.name;
      }
      let subtotal = 0;
      const prepared = [];
      const createdItems = [];
      for (const raw of items) {
        const qty = round2(Number(raw.quantity) || 0);
        const unitCost = Math.max(0, round2(Number(raw.unit_cost) || 0));
        if (qty <= 0) throw new Error("Quantity must be positive.");
        let itemType = raw.item_type === "spare_part" ? "spare_part" : "product";
        let record;
        if (raw.is_new && raw.new_item && typeof raw.new_item === "object") {
          const ni = raw.new_item;
          const name = String(ni.name || "").trim();
          if (!name) throw new Error("New item name is required.");
          const requestedBarcode = String(ni.barcode || "").trim();
          const barcodeFormat = ["EAN13", "EAN8", "CODE128"].includes(String(ni.barcode_format || "")) ? String(ni.barcode_format) : String(settings.barcode_format || "CODE128");
          let barcode = requestedBarcode;
          if (barcode) {
            const pHit = tx.prepare("SELECT 1 FROM products WHERE barcode = ? COLLATE NOCASE").get(barcode);
            const spHit = tx.prepare("SELECT 1 FROM spare_parts WHERE barcode = ? COLLATE NOCASE").get(barcode);
            if (pHit || spHit) {
              const dupErr = new Error(`Barcode "${barcode}" is already assigned to another item.`);
              dupErr.status = 409;
              throw dupErr;
            }
          } else {
            barcode = generateBarcode(barcodeFormat);
          }
          const sellingPrice = Math.max(0, round2(Number(ni.selling_price) || 0));
          const categoryId = ni.category_id ? Number(ni.category_id) : null;
          const catRow = categoryId ? tx.prepare("SELECT id, name, type FROM categories WHERE id = ?").get(categoryId) : void 0;
          if (categoryId && !catRow) {
            throw new Error("Selected category was not found.");
          }
          if (catRow && catRow.type === "expense") {
            throw new Error("Expense categories cannot be assigned to inventory items.");
          }
          const section = catRow?.type === "spare_part" ? "spare_part" : catRow?.type === "accessory" ? "accessory" : catRow?.type === "product" ? "product" : ni.section === "spare_part" ? "spare_part" : ni.section === "accessory" ? "accessory" : "product";
          if (section === "spare_part") {
            itemType = "spare_part";
            const sku = generateSku("PRT");
            const compatBrand = String(ni.compatible_brand || ni.brand || "").trim();
            const compatModel = String(ni.compatible_model || ni.model || "").trim();
            const quality = ["original", "oem", "compatible", "refurbished", "used"].includes(String(ni.quality || "")) ? String(ni.quality) : "original";
            const info2 = tx.prepare(
              `INSERT INTO spare_parts
                 (sku, barcode, barcode_format, name, category_id, compatible_brand, compatible_model, quality,
                  color, purchase_price, selling_price, available_qty, reserved_qty, damaged_qty, min_stock,
                  supplier_id, shelf_location, notes, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 0, 0, 0, 0, ?, '', '', ?, ?)`
            ).run(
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
            const newId = Number(info2.lastInsertRowid);
            record = { id: newId, sku, barcode, name };
            createdItems.push({ type: "spare_part", id: newId, name });
          } else {
            itemType = "product";
            const isAccessory = section === "accessory";
            const isPhoneCat = !isAccessory && Boolean(
              catRow?.name && /\b(smartphone|smartphones|feature phone|feature phones|mobile phone|mobile phones|iphone|iphones)\b|^phones?$/i.test(
                catRow.name.trim()
              )
            );
            const productType = isAccessory ? "accessory" : catRow ? isPhoneCat ? "phone" : "general" : ["phone", "general", "battery", "screen", "charger", "cable"].includes(String(ni.product_type || "")) ? String(ni.product_type) : "general";
            const isPhone = productType === "phone";
            const sku = generateSku(isAccessory ? "ACC" : isPhone ? "PHN" : "PRD");
            const brand = isPhone ? String(ni.brand || "").trim() : "";
            const model = isPhone ? String(ni.model || "").trim() : "";
            if (isPhone && !brand) {
              throw new Error(`Phone brand is required for "${name}".`);
            }
            const ram = isPhone ? String(ni.ram || "").trim() : "";
            const storage = isPhone ? String(ni.storage || "").trim() : "";
            const color = isPhone ? String(ni.color || "").trim() : "";
            const warrantyMonths = isAccessory ? 0 : Math.max(0, Number(ni.warranty_months) || 0);
            const info2 = tx.prepare(
              `INSERT INTO products
                 (sku, barcode, barcode_format, name, category_id, brand, model, ram, storage, color, description, product_type,
                  purchase_price, selling_price, quantity, min_stock, max_stock, supplier_id, image_url,
                  status, shelf_location, warranty_months, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 0, 0, 0, ?, '', 'active', '', ?, ?, ?)`
            ).run(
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
            const newId = Number(info2.lastInsertRowid);
            record = { id: newId, sku, barcode, name };
            createdItems.push({ type: isAccessory ? "accessory" : "product", id: newId, name });
          }
        } else {
          const table = itemType === "spare_part" ? "spare_parts" : "products";
          record = tx.prepare(`SELECT id, sku, barcode, name FROM ${table} WHERE id = ?`).get(Number(raw.item_id));
          if (!record) throw new Error(`Referenced ${itemType} not found.`);
        }
        const lineTotal = round2(qty * unitCost);
        subtotal = round2(subtotal + lineTotal);
        const imeis = Array.isArray(raw.imei_list) ? raw.imei_list.map((s) => String(s).trim()).filter(Boolean) : [];
        if (imeis.length > 0) {
          if (itemType !== "product") {
            throw new Error(`IMEIs cannot be assigned to spare part "${record.name}".`);
          }
          const flatImeis = [];
          for (const entry of imeis) {
            const parts = entry.split(/[|/]+/).map((s) => s.trim()).filter(Boolean);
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
          imei_list: imeis
        });
      }
      const discount = Math.max(0, round2(b.discount || 0));
      const taxRate = Math.max(0, Number(b.tax_rate) || 0);
      const taxable = Math.max(0, round2(subtotal - discount));
      const taxAmount = round2(taxable * taxRate / 100);
      const total = round2(taxable + taxAmount);
      const paidAmount = Math.min(total, Math.max(0, round2(b.paid_amount ?? total)));
      const remaining = Math.max(0, round2(total - paidAmount));
      const paymentStatus = remaining === 0 ? "paid" : paidAmount > 0 ? "partial" : "credit";
      const paymentMethod = ["cash", "card", "transfer", "other"].includes(b.payment_method) ? b.payment_method : "cash";
      const info = tx.prepare(
        `INSERT INTO purchases
           (invoice_no, supplier_id, supplier_name, subtotal, discount, tax_rate, tax_amount, total,
            paid_amount, remaining_balance, payment_status, status, payment_method, notes, user_id, user_name, purchase_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, ?)`
      ).run(
        invoiceNo,
        supplierId,
        supplierName || "Direct Purchase",
        subtotal,
        discount,
        taxRate,
        taxAmount,
        total,
        paidAmount,
        remaining,
        paymentStatus,
        paymentMethod,
        String(b.notes || "").trim(),
        req.user?.id ?? null,
        req.user?.full_name || "",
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
        if (item.item_type === "product") {
          const p = tx.prepare("SELECT quantity, warranty_months, selling_price, color, storage, ram FROM products WHERE id = ?").get(
            item.item_id
          );
          const newQty = round2(p.quantity + item.quantity);
          tx.prepare(
            "UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?"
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
            req.user?.full_name || "",
            now
          );
          for (const rawImei of item.imei_list) {
            const parts = rawImei.split(/[|/]+/).map((s) => s.trim()).filter(Boolean);
            const imei1 = parts[0] || "";
            const imei2 = parts[1] || "";
            if (!imei1) continue;
            const dup = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(imei1, imei1);
            if (dup) throw new Error(`Duplicate IMEI in purchase: ${imei1}`);
            if (imei2) {
              const dup2 = tx.prepare("SELECT 1 FROM phone_devices WHERE imei = ? COLLATE NOCASE OR (imei2 != '' AND imei2 = ? COLLATE NOCASE)").get(imei2, imei2);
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
              p.color || "",
              p.storage || "",
              p.ram || "",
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
          const sp = tx.prepare("SELECT available_qty FROM spare_parts WHERE id = ?").get(item.item_id);
          const newQty = round2(sp.available_qty + item.quantity);
          tx.prepare(
            "UPDATE spare_parts SET available_qty = ?, updated_at = ? WHERE id = ?"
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
            req.user?.full_name || "",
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
          nextDocNo("payment", "PAY"),
          supplierId,
          supplierName || "Direct Supplier",
          purchaseId,
          invoiceNo,
          paidAmount,
          paymentMethod,
          `Initial payment for ${invoiceNo}`,
          req.user?.id ?? null,
          req.user?.full_name || "",
          now
        );
        if (paymentMethod === "cash") {
          recordCashMovement({
            type: "purchase",
            amount: paidAmount,
            direction: "out",
            description: `Purchase ${invoiceNo} (${supplierName})`,
            referenceType: "purchase",
            referenceId: purchaseId,
            userId: req.user?.id,
            userName: req.user?.full_name || ""
          });
        }
      }
      return {
        purchase: tx.prepare("SELECT * FROM purchases WHERE id = ?").get(purchaseId),
        createdItems
      };
    });
    const purchaseRow = result.purchase;
    for (const ci of result.createdItems) {
      logActivity(
        req.user,
        ci.type === "spare_part" ? "spare_parts.create" : "products.create",
        ci.type === "spare_part" ? "spare_part" : "product",
        `${ci.name} (via Purchase ${purchaseRow.invoice_no})`
      );
    }
    logActivity(req.user, "purchases.create", "purchase", purchaseRow.invoice_no);
    res.status(201).json(result.purchase);
  } catch (err) {
    const status = err?.status || 400;
    const msg = err instanceof Error ? err.message : "Purchase creation failed";
    const isBarcodeConstraint = /unique constraint|barcode/i.test(msg);
    res.status(isBarcodeConstraint ? 409 : status).json({ error: msg });
  }
});
function recomputeRepairTotals(tx, repairId) {
  const parts = tx.prepare(
    "SELECT COALESCE(SUM(quantity * unit_cost), 0) AS cost, COALESCE(SUM(quantity * unit_price), 0) AS charge FROM repair_parts WHERE repair_id = ? AND state IN ('reserved','consumed')"
  ).get(repairId);
  const repair = tx.prepare("SELECT labor_cost, paid_amount FROM repairs WHERE id = ?").get(repairId);
  const total = round2((repair.labor_cost || 0) + (parts.charge || 0));
  const remaining = Math.max(0, round2(total - (repair.paid_amount || 0)));
  const payStatus = remaining === 0 && total >= 0 ? repair.paid_amount > 0 || total === 0 ? "paid" : "unpaid" : repair.paid_amount > 0 ? "partial" : "unpaid";
  tx.prepare(
    "UPDATE repairs SET parts_cost = ?, parts_charge = ?, total_price = ?, remaining_balance = ?, payment_status = ?, updated_at = ? WHERE id = ?"
  ).run(round2(parts.cost), round2(parts.charge), total, remaining, payStatus, (/* @__PURE__ */ new Date()).toISOString(), repairId);
}
operationsRouter.get("/repairs", requireAuth, requirePerm("repairs.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const status = String(req.query.status || "").trim();
  const where = [];
  const params = [];
  if (q) {
    where.push(
      "(r.ticket_no LIKE ? OR r.customer_name LIKE ? OR r.customer_phone LIKE ? OR r.imei LIKE ? OR r.brand LIKE ? OR r.model LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    where.push("r.status = ?");
    params.push(status);
  }
  const rows = db.prepare(
    `SELECT r.*,
              e.expense_no AS loss_expense_no,
              e.amount AS loss_amount,
              e.description AS loss_description,
              e.expense_date AS loss_date,
              e.responsible_name AS loss_user_name
       FROM repairs r
       LEFT JOIN expenses e ON e.repair_id = r.id AND e.category = 'Repair Loss'
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY r.id DESC
       LIMIT 300`
  ).all(...params);
  res.json(rows);
});
operationsRouter.get("/repairs/failed", requireAuth, requirePerm("repairs.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const where = ["r.status = 'failed'"];
  const params = [];
  if (q) {
    where.push("(r.ticket_no LIKE ? OR r.customer_name LIKE ? OR r.brand LIKE ? OR r.model LIKE ? OR e.description LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const rows = db.prepare(
    `SELECT r.id AS repair_id, r.ticket_no, r.customer_name, r.customer_phone, r.brand, r.model, r.imei, r.technician_name,
              e.id AS expense_id, e.expense_no, e.amount AS loss_amount, e.description AS loss_description,
              e.expense_date AS loss_date, e.responsible_name AS recorded_by, e.created_at AS recorded_at
       FROM repairs r
       LEFT JOIN expenses e ON e.repair_id = r.id AND e.category = 'Repair Loss'
       WHERE ${where.join(" AND ")}
       ORDER BY COALESCE(e.id, r.id) DESC
       LIMIT 300`
  ).all(...params);
  res.json(rows);
});
operationsRouter.get("/repairs/losses", requireAuth, requirePerm("repairs.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const where = ["e.category = 'Repair Loss'"];
  const params = [];
  if (q) {
    where.push("(e.expense_no LIKE ? OR e.description LIKE ? OR e.responsible_name LIKE ? OR r.ticket_no LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const rows = db.prepare(
    `SELECT e.id AS expense_id, e.expense_no, e.amount AS loss_amount, e.description AS loss_description,
              e.expense_date AS loss_date, e.responsible_name AS recorded_by, e.created_at AS recorded_at,
              e.repair_id, r.ticket_no, r.brand, r.model, r.customer_name
       FROM expenses e
       LEFT JOIN repairs r ON r.id = e.repair_id
       WHERE ${where.join(" AND ")}
       ORDER BY e.id DESC
       LIMIT 300`
  ).all(...params);
  res.json(rows);
});
operationsRouter.post("/repairs/losses", requireAuth, requirePerm("repairs.manage"), (req, res) => {
  const b = req.body || {};
  const amount = round2(Number(b.amount) || 0);
  const description = String(b.description || "").trim();
  const idempotencyKey = String(b.idempotency_key || "").trim() || null;
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: "Loss amount must be greater than zero." });
    return;
  }
  if (!description) {
    res.status(400).json({ error: "Loss description is required." });
    return;
  }
  try {
    const created = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM expenses WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("DUPLICATE_REPAIR_LOSS");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const expenseNo = nextDocNo("expense", "EXP");
      const info = tx.prepare(
        `INSERT INTO expenses
           (expense_no, category, description, amount, payment_method, expense_date, responsible_name, notes, receipt_url, user_id, repair_id, idempotency_key, created_at)
           VALUES (?, 'Repair Loss', ?, ?, 'non_cash', ?, ?, '', '', ?, NULL, ?, ?)`
      ).run(
        expenseNo,
        description,
        amount,
        now.slice(0, 10),
        req.user?.full_name || req.user?.username || "",
        req.user?.id ?? null,
        idempotencyKey,
        now
      );
      return tx.prepare(
        `SELECT e.id AS expense_id, e.expense_no, e.amount AS loss_amount, e.description AS loss_description,
                  e.expense_date AS loss_date, e.responsible_name AS recorded_by, e.created_at AS recorded_at,
                  e.repair_id
           FROM expenses e WHERE e.id = ?`
      ).get(Number(info.lastInsertRowid));
    });
    logActivity(
      req.user,
      "repairs.loss_create",
      "expense",
      created.expense_no,
      `Repair Loss: ${amount} (${description})`
    );
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === "DUPLICATE_REPAIR_LOSS") {
      res.status(409).json({ error: "This repair loss was already recorded." });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to record repair loss" });
  }
});
operationsRouter.get("/repairs/:id", requireAuth, requirePerm("repairs.view"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const repair = db.prepare("SELECT * FROM repairs WHERE id = ?").get(id);
  if (!repair) {
    res.status(404).json({ error: "Repair ticket not found." });
    return;
  }
  const loss = db.prepare("SELECT * FROM expenses WHERE repair_id = ? AND category = 'Repair Loss' ORDER BY id DESC LIMIT 1").get(id);
  res.json({
    repair,
    parts: db.prepare("SELECT * FROM repair_parts WHERE repair_id = ? ORDER BY id ASC").all(id),
    payments: db.prepare("SELECT * FROM payments WHERE reference_type = 'repair' AND reference_id = ? ORDER BY id ASC").all(id),
    loss: loss || null
  });
});
operationsRouter.post("/repairs", requireAuth, requirePerm("repairs.manage"), (req, res) => {
  const b = req.body || {};
  const customerName = String(b.customer_name || "").trim();
  if (!customerName) {
    res.status(400).json({ error: "Customer name is required." });
    return;
  }
  const db = getDb();
  const settings = getAllSettings();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const ticketNo = nextDocNo("repair", String(settings.repair_prefix || "REP"));
  let photos = [];
  if (Array.isArray(b.photos)) {
    try {
      photos = b.photos.filter((x) => typeof x === "string" && x).slice(0, 5).map((x) => saveBase64Image(x, "rep"));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid photo" });
      return;
    }
  }
  let techName = "";
  if (b.technician_id) {
    const t = db.prepare("SELECT full_name FROM users WHERE id = ?").get(Number(b.technician_id));
    techName = t?.full_name || "";
  }
  const laborCost = Math.max(0, round2(b.labor_cost || 0));
  const warrantyDays = Math.max(0, Number(b.warranty_days ?? settings.default_repair_warranty_days) || 0);
  const info = db.prepare(
    `INSERT INTO repairs
       (ticket_no, customer_id, customer_name, customer_phone, customer_address, brand, model, imei, color,
        device_condition, accessories_received, visible_damage, reported_problem, diagnosis, repair_description,
        internal_notes, customer_notes, photos_json, technician_id, technician_name, labor_cost, parts_cost,
        parts_charge, total_price, paid_amount, remaining_balance, payment_status, status, estimated_date,
        warranty_days, user_id, user_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, 'unpaid', 'received', ?, ?, ?, ?, ?, ?)`
  ).run(
    ticketNo,
    b.customer_id ? Number(b.customer_id) : null,
    customerName,
    String(b.customer_phone || "").trim(),
    String(b.customer_address || "").trim(),
    String(b.brand || "").trim(),
    String(b.model || "").trim(),
    String(b.imei || "").trim(),
    String(b.color || "").trim(),
    String(b.device_condition || "").trim(),
    String(b.accessories_received || "").trim(),
    String(b.visible_damage || "").trim(),
    String(b.reported_problem || "").trim(),
    String(b.diagnosis || "").trim(),
    String(b.repair_description || "").trim(),
    String(b.internal_notes || "").trim(),
    String(b.customer_notes || "").trim(),
    JSON.stringify(photos),
    b.technician_id ? Number(b.technician_id) : null,
    techName,
    laborCost,
    laborCost,
    laborCost,
    String(b.estimated_date || "").trim(),
    warrantyDays,
    req.user?.id ?? null,
    req.user?.full_name || "",
    now,
    now
  );
  const repairId = Number(info.lastInsertRowid);
  logActivity(req.user, "repairs.create", "repair", ticketNo, `${b.brand || ""} ${b.model || ""}`);
  res.status(201).json(db.prepare("SELECT * FROM repairs WHERE id = ?").get(repairId));
});
operationsRouter.put("/repairs/:id", requireAuth, requirePerm("repairs.manage"), (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  try {
    const updated = withTransaction((tx) => {
      const existing = tx.prepare("SELECT * FROM repairs WHERE id = ?").get(id);
      if (!existing) throw new Error("Repair ticket not found.");
      if (existing.status === "failed" && b.status && b.status !== "failed") {
        throw new Error("Failed repairs cannot be reopened through status edit.");
      }
      const validStatuses = [
        "received",
        "waiting_diagnosis",
        "diagnosed",
        "waiting_approval",
        "waiting_parts",
        "in_progress",
        "ready",
        "delivered",
        "cancelled"
      ];
      const newStatus = existing.status === "failed" ? "failed" : validStatuses.includes(b.status) ? String(b.status) : String(existing.status);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let techName = String(existing.technician_name || "");
      const techId = b.technician_id !== void 0 ? b.technician_id ? Number(b.technician_id) : null : existing.technician_id;
      if (techId) {
        const t = tx.prepare("SELECT full_name FROM users WHERE id = ?").get(techId);
        techName = t?.full_name || "";
      } else {
        techName = "";
      }
      if (newStatus === "cancelled" && existing.status !== "cancelled") {
        const reservedParts = tx.prepare("SELECT * FROM repair_parts WHERE repair_id = ? AND state = 'reserved'").all(id);
        for (const rp of reservedParts) {
          const sp = tx.prepare("SELECT available_qty, reserved_qty FROM spare_parts WHERE id = ?").get(rp.spare_part_id);
          const newAvail = round2(sp.available_qty + rp.quantity);
          const newRes = Math.max(0, round2(sp.reserved_qty - rp.quantity));
          tx.prepare(
            "UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?"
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
            `Repair ${existing.ticket_no} cancelled \u2014 released reserved part`,
            id,
            req.user?.id ?? null,
            req.user?.full_name || "",
            now
          );
        }
      }
      const completedDate = ["ready", "delivered"].includes(newStatus) && !existing.completed_date ? now.slice(0, 10) : String(existing.completed_date || "");
      const deliveredDate = newStatus === "delivered" && !existing.delivered_date ? now.slice(0, 10) : String(existing.delivered_date || "");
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
      if (newStatus === "delivered" && warrantyDays > 0) {
        const existsW = tx.prepare("SELECT 1 FROM warranties WHERE source_type = 'repair' AND source_id = ?").get(id);
        if (!existsW) {
          const end = addDays(now, warrantyDays);
          tx.prepare(
            `INSERT INTO warranties
             (warranty_no, type, source_type, source_id, source_no, customer_id, customer_name, customer_phone,
              item_name, imei, start_date, end_date, duration_days, status, notes, created_at)
             VALUES (?, 'repair', 'repair', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
          ).run(
            nextDocNo("warranty", "WRN"),
            id,
            String(existing.ticket_no),
            existing.customer_id,
            String(b.customer_name ?? existing.customer_name),
            String(b.customer_phone ?? existing.customer_phone),
            `${String(b.brand ?? existing.brand)} ${String(b.model ?? existing.model)} \u2014 ${String(b.repair_description ?? existing.reported_problem)}`.trim(),
            String(b.imei ?? existing.imei),
            now.slice(0, 10),
            end.slice(0, 10),
            warrantyDays,
            `Repair warranty for ticket ${existing.ticket_no}`,
            now
          );
        }
      }
      return tx.prepare("SELECT * FROM repairs WHERE id = ?").get(id);
    });
    logActivity(req.user, "repairs.update", "repair", id, `Status: ${updated.status}`);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Update failed" });
  }
});
operationsRouter.post("/repairs/:id/fail", requireAuth, requirePerm("repairs.manage"), (req, res) => {
  const repairId = Number(req.params.id);
  const lossAmount = round2(Number(req.body?.loss_amount) || 0);
  const description = String(req.body?.description || "").trim();
  if (lossAmount <= 0) {
    res.status(400).json({ error: "Loss amount must be greater than zero." });
    return;
  }
  if (!description) {
    res.status(400).json({ error: "Loss description is required." });
    return;
  }
  try {
    const result = withTransaction((tx) => {
      const repair = tx.prepare("SELECT * FROM repairs WHERE id = ?").get(repairId);
      if (!repair) throw new Error("Repair ticket not found.");
      if (repair.status === "failed") throw new Error("This repair is already marked as failed.");
      if (repair.status === "cancelled") throw new Error("Cancelled repairs cannot be marked as failed.");
      const existingLoss = tx.prepare("SELECT id FROM expenses WHERE repair_id = ? AND category = 'Repair Loss'").get(repairId);
      if (existingLoss) throw new Error("A Repair Loss record already exists for this repair.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const expenseNo = nextDocNo("expense", "EXP");
      const reservedParts = tx.prepare("SELECT * FROM repair_parts WHERE repair_id = ? AND state = 'reserved'").all(repairId);
      for (const rp of reservedParts) {
        const sp = tx.prepare("SELECT available_qty, reserved_qty FROM spare_parts WHERE id = ?").get(rp.spare_part_id);
        const newAvail = round2(sp.available_qty + rp.quantity);
        const newRes = Math.max(0, round2(sp.reserved_qty - rp.quantity));
        tx.prepare("UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?").run(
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
          `Repair ${repair.ticket_no} failed \u2014 released reserved part`,
          repairId,
          req.user?.id ?? null,
          req.user?.full_name || "",
          now
        );
      }
      tx.prepare(
        "UPDATE repairs SET status = 'failed', remaining_balance = 0, updated_at = ? WHERE id = ?"
      ).run(now, repairId);
      const expInfo = tx.prepare(
        `INSERT INTO expenses
           (expense_no, category, description, amount, payment_method, expense_date, responsible_name, notes, receipt_url, user_id, repair_id, created_at)
           VALUES (?, 'Repair Loss', ?, ?, 'non_cash', ?, ?, ?, '', ?, ?, ?)`
      ).run(
        expenseNo,
        description,
        lossAmount,
        now.slice(0, 10),
        req.user?.full_name || req.user?.username || "",
        `Repair ${repair.ticket_no} (${repair.brand} ${repair.model})`.trim(),
        req.user?.id ?? null,
        repairId,
        now
      );
      return {
        repair: tx.prepare("SELECT * FROM repairs WHERE id = ?").get(repairId),
        expense: tx.prepare("SELECT * FROM expenses WHERE id = ?").get(Number(expInfo.lastInsertRowid))
      };
    });
    logActivity(
      req.user,
      "repairs.fail",
      "repair",
      repairId,
      `Marked failed \u2014 Repair Loss: ${lossAmount} (${description})`
    );
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to record repair loss" });
  }
});
operationsRouter.post(
  "/repairs/:id/parts",
  requireAuth,
  requirePerm("repairs.manage"),
  (req, res) => {
    const repairId = Number(req.params.id);
    const sparePartId = Number(req.body?.spare_part_id);
    const qty = round2(Number(req.body?.quantity) || 1);
    if (!sparePartId || qty <= 0) {
      res.status(400).json({ error: "Valid spare part and positive quantity are required." });
      return;
    }
    try {
      const result = withTransaction((tx) => {
        const repair = tx.prepare("SELECT id, ticket_no, status FROM repairs WHERE id = ?").get(repairId);
        if (!repair) throw new Error("Repair ticket not found.");
        if (repair.status === "cancelled" || repair.status === "failed") {
          throw new Error(`Cannot add parts to a ${repair.status} repair.`);
        }
        const sp = tx.prepare("SELECT * FROM spare_parts WHERE id = ?").get(sparePartId);
        if (!sp) throw new Error("Spare part not found.");
        if (sp.available_qty < qty) {
          throw new Error(`Insufficient available stock for "${sp.name}". Available: ${sp.available_qty}`);
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const unitPrice = round2(req.body?.unit_price ?? sp.selling_price);
        const newAvail = round2(sp.available_qty - qty);
        const newRes = round2(sp.reserved_qty + qty);
        tx.prepare(
          "UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?"
        ).run(newAvail, newRes, now, sp.id);
        const info = tx.prepare(
          `INSERT INTO repair_parts
             (repair_id, spare_part_id, part_name, sku, barcode, quality, quantity, unit_cost, unit_price, state, reserved_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?)`
        ).run(repairId, sp.id, sp.name, sp.sku, sp.barcode, sp.quality, qty, sp.purchase_price, unitPrice, now);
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
          req.user?.full_name || "",
          now
        );
        recomputeRepairTotals(tx, repairId);
        return tx.prepare("SELECT * FROM repair_parts WHERE id = ?").get(Number(info.lastInsertRowid));
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Reserve failed" });
    }
  }
);
operationsRouter.post(
  "/repairs/:id/parts/:partLineId/consume",
  requireAuth,
  requirePerm("repairs.consume_parts"),
  (req, res) => {
    const repairId = Number(req.params.id);
    const lineId = Number(req.params.partLineId);
    try {
      withTransaction((tx) => {
        const line = tx.prepare("SELECT * FROM repair_parts WHERE id = ? AND repair_id = ?").get(lineId, repairId);
        if (!line) throw new Error("Repair part line not found.");
        if (line.state === "consumed") throw new Error("This part has already been consumed (prevented double deduction).");
        if (line.state !== "reserved") throw new Error("Only reserved parts can be consumed.");
        const repair = tx.prepare("SELECT ticket_no FROM repairs WHERE id = ?").get(repairId);
        const sp = tx.prepare("SELECT reserved_qty, available_qty FROM spare_parts WHERE id = ?").get(line.spare_part_id);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const newRes = Math.max(0, round2(sp.reserved_qty - line.quantity));
        tx.prepare("UPDATE spare_parts SET reserved_qty = ?, updated_at = ? WHERE id = ?").run(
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
          `Consumed in repair ${repair.ticket_no} (reserved \u2192 consumed, no double deduction)`,
          repairId,
          req.user?.id ?? null,
          req.user?.full_name || "",
          now
        );
        recomputeRepairTotals(tx, repairId);
      });
      logActivity(req.user, "repairs.consume_part", "repair", repairId, `Line ${lineId}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Consume failed" });
    }
  }
);
operationsRouter.post(
  "/repairs/:id/parts/:partLineId/release",
  requireAuth,
  requirePerm("repairs.manage"),
  (req, res) => {
    const repairId = Number(req.params.id);
    const lineId = Number(req.params.partLineId);
    try {
      withTransaction((tx) => {
        const line = tx.prepare("SELECT * FROM repair_parts WHERE id = ? AND repair_id = ?").get(lineId, repairId);
        if (!line) throw new Error("Repair part line not found.");
        if (line.state !== "reserved") throw new Error("Only reserved parts can be released.");
        const repair = tx.prepare("SELECT ticket_no FROM repairs WHERE id = ?").get(repairId);
        const sp = tx.prepare("SELECT available_qty, reserved_qty FROM spare_parts WHERE id = ?").get(line.spare_part_id);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const newAvail = round2(sp.available_qty + line.quantity);
        const newRes = Math.max(0, round2(sp.reserved_qty - line.quantity));
        tx.prepare(
          "UPDATE spare_parts SET available_qty = ?, reserved_qty = ?, updated_at = ? WHERE id = ?"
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
          req.user?.full_name || "",
          now
        );
        recomputeRepairTotals(tx, repairId);
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Release failed" });
    }
  }
);
operationsRouter.post("/repairs/:id/payments", requireAuth, requirePerm("debts.manage"), (req, res) => {
  const repairId = Number(req.params.id);
  const amount = round2(Number(req.body?.amount) || 0);
  const method = ["cash", "card", "transfer", "other"].includes(req.body?.method) ? req.body.method : "cash";
  const idempotencyKey = req.body?.idempotency_key ? String(req.body.idempotency_key) : null;
  if (amount <= 0) {
    res.status(400).json({ error: "Payment amount must be greater than zero." });
    return;
  }
  try {
    const payment = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM payments WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("Duplicate payment detected.");
      }
      const repair = tx.prepare("SELECT * FROM repairs WHERE id = ?").get(repairId);
      if (!repair) throw new Error("Repair ticket not found.");
      const applied = Math.min(amount, repair.remaining_balance > 0 ? repair.remaining_balance : amount);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const payNo = nextDocNo("payment", "PAY");
      const info = tx.prepare(
        `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, notes, user_id, user_name, idempotency_key, created_at)
           VALUES (?, 'customer', ?, ?, 'repair', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        payNo,
        repair.customer_id,
        repair.customer_name,
        repairId,
        repair.ticket_no,
        applied,
        method,
        String(req.body?.notes || "").trim(),
        req.user?.id ?? null,
        req.user?.full_name || "",
        idempotencyKey,
        now
      );
      tx.prepare("UPDATE repairs SET paid_amount = ROUND(paid_amount + ?, 2), updated_at = ? WHERE id = ?").run(
        applied,
        now,
        repairId
      );
      recomputeRepairTotals(tx, repairId);
      if (method === "cash") {
        recordCashMovement({
          type: "repair_payment",
          amount: applied,
          direction: "in",
          description: `Repair Payment ${repair.ticket_no} (${repair.customer_name})`,
          referenceType: "repair",
          referenceId: repairId,
          userId: req.user?.id,
          userName: req.user?.full_name || ""
        });
      }
      return tx.prepare("SELECT * FROM payments WHERE id = ?").get(Number(info.lastInsertRowid));
    });
    res.status(201).json(payment);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Payment failed" });
  }
});
operationsRouter.get("/debts/summary", requireAuth, requirePerm("debts.view"), (_req, res) => {
  const db = getDb();
  const customerDebts = db.prepare(
    `SELECT 'sale' AS source_type, id AS source_id, invoice_no AS doc_no, customer_id, customer_name, customer_phone, total, paid_amount, remaining_balance, created_at
       FROM sales WHERE remaining_balance > 0 AND status != 'cancelled'
       UNION ALL
       SELECT 'repair' AS source_type, id AS source_id, ticket_no AS doc_no, customer_id, customer_name, customer_phone, total_price AS total, paid_amount, remaining_balance, created_at
       FROM repairs WHERE remaining_balance > 0 AND status NOT IN ('cancelled','failed')
       ORDER BY created_at DESC`
  ).all();
  const supplierDebts = db.prepare(
    `SELECT 'purchase' AS source_type, id AS source_id, invoice_no AS doc_no, supplier_id, supplier_name, total, paid_amount, remaining_balance, purchase_date AS created_at
       FROM purchases WHERE remaining_balance > 0 AND status != 'cancelled'
       ORDER BY created_at DESC`
  ).all();
  const recentPayments = db.prepare("SELECT * FROM payments ORDER BY id DESC LIMIT 100").all();
  res.json({ customerDebts, supplierDebts, recentPayments });
});
operationsRouter.post("/debts/pay", requireAuth, requirePerm("debts.manage"), (req, res) => {
  const b = req.body || {};
  const sourceType = String(b.source_type || "");
  const sourceId = Number(b.source_id);
  const amount = round2(Number(b.amount) || 0);
  const method = ["cash", "card", "transfer", "other"].includes(b.method) ? b.method : "cash";
  const idempotencyKey = b.idempotency_key ? String(b.idempotency_key) : null;
  if (!["sale", "repair", "purchase"].includes(sourceType) || !sourceId || amount <= 0) {
    res.status(400).json({ error: "Valid invoice/ticket and positive payment amount are required." });
    return;
  }
  try {
    const payment = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM payments WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("Duplicate payment prevented.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const payNo = nextDocNo("payment", "PAY");
      if (sourceType === "sale") {
        const s = tx.prepare("SELECT * FROM sales WHERE id = ?").get(sourceId);
        if (!s) throw new Error("Sale not found.");
        if (s.remaining_balance <= 0) throw new Error("Sale is already fully paid.");
        const applied2 = Math.min(amount, s.remaining_balance);
        const newRem2 = round2(s.remaining_balance - applied2);
        tx.prepare(
          "UPDATE sales SET paid_amount = ROUND(paid_amount + ?, 2), remaining_balance = ?, payment_status = ? WHERE id = ?"
        ).run(applied2, newRem2, newRem2 === 0 ? "paid" : "partial", sourceId);
        const info2 = tx.prepare(
          `INSERT INTO payments
             (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
              amount, method, notes, user_id, user_name, idempotency_key, created_at)
             VALUES (?, 'customer', ?, ?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(payNo, s.customer_id, s.customer_name, sourceId, s.invoice_no, applied2, method, String(b.notes || ""), req.user?.id ?? null, req.user?.full_name || "", idempotencyKey, now);
        if (method === "cash") {
          recordCashMovement({
            type: "customer_payment",
            amount: applied2,
            direction: "in",
            description: `Customer Payment ${s.invoice_no} (${s.customer_name})`,
            referenceType: "sale",
            referenceId: sourceId,
            userId: req.user?.id,
            userName: req.user?.full_name || ""
          });
        }
        return tx.prepare("SELECT * FROM payments WHERE id = ?").get(Number(info2.lastInsertRowid));
      }
      if (sourceType === "repair") {
        const r = tx.prepare("SELECT * FROM repairs WHERE id = ?").get(sourceId);
        if (!r) throw new Error("Repair ticket not found.");
        if (r.remaining_balance <= 0) throw new Error("Repair is already fully paid.");
        const applied2 = Math.min(amount, r.remaining_balance);
        tx.prepare("UPDATE repairs SET paid_amount = ROUND(paid_amount + ?, 2), updated_at = ? WHERE id = ?").run(applied2, now, sourceId);
        recomputeRepairTotals(tx, sourceId);
        const info2 = tx.prepare(
          `INSERT INTO payments
             (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
              amount, method, notes, user_id, user_name, idempotency_key, created_at)
             VALUES (?, 'customer', ?, ?, 'repair', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(payNo, r.customer_id, r.customer_name, sourceId, r.ticket_no, applied2, method, String(b.notes || ""), req.user?.id ?? null, req.user?.full_name || "", idempotencyKey, now);
        if (method === "cash") {
          recordCashMovement({
            type: "repair_payment",
            amount: applied2,
            direction: "in",
            description: `Repair Payment ${r.ticket_no} (${r.customer_name})`,
            referenceType: "repair",
            referenceId: sourceId,
            userId: req.user?.id,
            userName: req.user?.full_name || ""
          });
        }
        return tx.prepare("SELECT * FROM payments WHERE id = ?").get(Number(info2.lastInsertRowid));
      }
      const p = tx.prepare("SELECT * FROM purchases WHERE id = ?").get(sourceId);
      if (!p) throw new Error("Purchase not found.");
      if (p.remaining_balance <= 0) throw new Error("Purchase is already fully paid.");
      const applied = Math.min(amount, p.remaining_balance);
      const newRem = round2(p.remaining_balance - applied);
      tx.prepare(
        "UPDATE purchases SET paid_amount = ROUND(paid_amount + ?, 2), remaining_balance = ?, payment_status = ? WHERE id = ?"
      ).run(applied, newRem, newRem === 0 ? "paid" : "partial", sourceId);
      const info = tx.prepare(
        `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, notes, user_id, user_name, idempotency_key, created_at)
           VALUES (?, 'supplier', ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(payNo, p.supplier_id, p.supplier_name, sourceId, p.invoice_no, applied, method, String(b.notes || ""), req.user?.id ?? null, req.user?.full_name || "", idempotencyKey, now);
      if (method === "cash") {
        recordCashMovement({
          type: "supplier_payment",
          amount: applied,
          direction: "out",
          description: `Supplier Payment ${p.invoice_no} (${p.supplier_name})`,
          referenceType: "purchase",
          referenceId: sourceId,
          userId: req.user?.id,
          userName: req.user?.full_name || ""
        });
      }
      return tx.prepare("SELECT * FROM payments WHERE id = ?").get(Number(info.lastInsertRowid));
    });
    res.status(201).json(payment);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Payment failed" });
  }
});
operationsRouter.get("/returns", requireAuth, requirePerm("returns.manage"), (_req, res) => {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM returns ORDER BY id DESC LIMIT 300").all();
  res.json(
    rows.map((r) => ({
      ...r,
      items: db.prepare("SELECT * FROM return_items WHERE return_id = ?").all(Number(r.id))
    }))
  );
});
function computeSaleItemNetUnit(tx, saleId, saleDiscount, si) {
  const lineNetBeforeSaleDisc = round2(si.unit_price * si.quantity - si.discount);
  const grossUnit = si.quantity > 0 ? lineNetBeforeSaleDisc / si.quantity : 0;
  if (!saleDiscount || saleDiscount <= 0) {
    return round2(grossUnit);
  }
  const agg = tx.prepare("SELECT COALESCE(SUM(unit_price * quantity - discount), 0) AS total_net FROM sale_items WHERE sale_id = ?").get(saleId);
  const totalNet = Number(agg?.total_net) || 0;
  if (totalNet <= 0) return round2(grossUnit);
  const discountRatio = Math.min(1, Math.max(0, saleDiscount / totalNet));
  return round2(grossUnit * (1 - discountRatio));
}
function getSaleActualPaid(tx, saleId, salePaidFallback) {
  const payRow = tx.prepare("SELECT COALESCE(SUM(amount), 0) AS amt FROM payments WHERE reference_type = 'sale' AND reference_id = ?").get(saleId);
  return round2(Math.max(Number(payRow?.amt) || 0, Number(salePaidFallback) || 0));
}
function getSalePriorActualRefunded(tx, saleId) {
  const row = tx.prepare(
    "SELECT COALESCE(SUM(actual_refunded), 0) AS amt FROM returns WHERE original_sale_id = ? AND type IN ('sale_return','exchange')"
  ).get(saleId);
  return round2(Number(row?.amt) || 0);
}
operationsRouter.post("/returns", requireAuth, requirePerm("returns.manage"), (req, res) => {
  const b = req.body || {};
  const originalSaleId = Number(b.original_sale_id);
  const returnItems = Array.isArray(b.items) ? b.items : [];
  const idempotencyKey = String(b.idempotency_key || "").trim() || null;
  if (!originalSaleId || returnItems.length === 0) {
    res.status(400).json({ error: "Original sale and at least one returned item are required." });
    return;
  }
  try {
    const created = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM returns WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("DUPLICATE_RETURN");
      }
      const sale = tx.prepare("SELECT * FROM sales WHERE id = ?").get(originalSaleId);
      if (!sale) throw new Error("Original sale not found.");
      if (sale.status === "cancelled") throw new Error("Cannot return a cancelled sale.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const returnNo = nextDocNo("return", "RET");
      const requestedMethod = String(b.refund_method || "cash");
      const refundMethod = ["cash", "card", "transfer", "store_credit", "debt_adjust", "none"].includes(requestedMethod) ? requestedMethod : "cash";
      let totalRefund = 0;
      const lines = [];
      for (const raw of returnItems) {
        const si = tx.prepare("SELECT * FROM sale_items WHERE id = ? AND sale_id = ?").get(Number(raw.sale_item_id), originalSaleId);
        if (!si) throw new Error("Sale item not found.");
        const qty = round2(Number(raw.quantity) || 0);
        const maxReturn = round2(si.quantity - si.returned_qty);
        if (qty <= 0 || qty > maxReturn) {
          throw new Error(`Invalid return quantity for "${si.product_name}". Max: ${maxReturn}`);
        }
        if (si.device_id) {
          const dev = tx.prepare("SELECT id, status FROM phone_devices WHERE id = ?").get(si.device_id);
          if (!dev || dev.status !== "sold") {
            throw new Error(`Device IMEI ${si.imei || si.device_id} is not in sold state (prevents duplicate return).`);
          }
        }
        const netUnit = computeSaleItemNetUnit(tx, originalSaleId, Number(sale.sale_discount) || 0, si);
        const condition = raw.condition === "damaged" ? "damaged" : "good";
        totalRefund = round2(totalRefund + qty * netUnit);
        lines.push({
          sale_item_id: si.id,
          product_id: si.product_id,
          device_id: si.device_id,
          imei: si.imei || "",
          product_name: si.product_name,
          qty,
          unit_price: netUnit,
          cost_price: si.cost_price,
          condition
        });
      }
      const debtApplied = round2(Math.min(totalRefund, Math.max(0, Number(sale.remaining_balance) || 0)));
      const remainingAfterDebt = round2(Math.max(0, totalRefund - debtApplied));
      const actualPaid = getSaleActualPaid(tx, originalSaleId, sale.paid_amount);
      const priorRefunded = getSalePriorActualRefunded(tx, originalSaleId);
      const refundableCap = round2(Math.max(0, actualPaid - priorRefunded));
      const actualRefunded = round2(Math.min(remainingAfterDebt, refundableCap));
      if (actualRefunded > 0 && refundMethod === "store_credit" && !sale.customer_id) {
        throw new Error("Store credit refund requires a registered customer on the original sale.");
      }
      const effectiveMethod = actualRefunded <= 0 ? debtApplied > 0 ? "debt_adjust" : "none" : refundMethod;
      if (effectiveMethod === "debt_adjust" && debtApplied <= 0 && actualRefunded > 0) {
        throw new Error("This invoice has no remaining balance to deduct from.");
      }
      const info = tx.prepare(
        `INSERT INTO returns
           (return_no, type, original_sale_id, original_invoice_no, customer_id, party_name,
            reason, total_refund, debt_applied, actual_refunded, exchange_diff, cash_received,
            refund_method, notes, idempotency_key, user_id, user_name, created_at)
           VALUES (?, 'sale_return', ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`
      ).run(
        returnNo,
        originalSaleId,
        sale.invoice_no,
        sale.customer_id,
        sale.customer_name,
        String(b.reason || "").trim(),
        totalRefund,
        debtApplied,
        actualRefunded,
        effectiveMethod,
        String(b.notes || "").trim(),
        idempotencyKey,
        req.user?.id ?? null,
        req.user?.full_name || "",
        now
      );
      const returnId = Number(info.lastInsertRowid);
      for (const line of lines) {
        tx.prepare(
          "UPDATE sale_items SET returned_qty = ROUND(returned_qty + ?, 2) WHERE id = ?"
        ).run(line.qty, line.sale_item_id);
        const restocked = line.condition === "good" ? 1 : 0;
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
        const p = tx.prepare("SELECT quantity FROM products WHERE id = ?").get(line.product_id);
        if (line.condition === "good") {
          const newQty = round2(p.quantity + line.qty);
          tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(
            newQty,
            now,
            line.product_id
          );
          const consumptions = tx.prepare(
            `SELECT batch_id, qty FROM sale_item_batch_consumptions
               WHERE sale_item_id = ? ORDER BY id DESC`
          ).all(line.sale_item_id);
          let leftToRestore = line.qty;
          for (const c of consumptions) {
            if (leftToRestore <= 0) break;
            const take = Math.min(leftToRestore, c.qty);
            tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty + ?, 2) WHERE id = ?").run(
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
            req.user?.full_name || "",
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
            `Damaged return ${returnNo} \u2014 NOT restocked`,
            returnId,
            req.user?.id ?? null,
            req.user?.full_name || "",
            now
          );
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'damaged' WHERE id = ?").run(line.device_id);
          }
        }
        if (line.imei) {
          tx.prepare(
            "UPDATE warranties SET status = 'void', notes = notes || ? WHERE source_type = 'sale' AND source_id = ? AND imei = ? AND status = 'active'"
          ).run(`
[VOIDED by return ${returnNo}]`, originalSaleId, line.imei);
        } else {
          tx.prepare(
            "UPDATE warranties SET status = 'void', notes = notes || ? WHERE source_type = 'sale' AND source_id = ? AND item_name = ? AND status = 'active'"
          ).run(`
[VOIDED by return ${returnNo}]`, originalSaleId, line.product_name);
        }
      }
      if (debtApplied > 0) {
        const newBal = round2(Math.max(0, sale.remaining_balance - debtApplied));
        tx.prepare("UPDATE sales SET remaining_balance = ?, payment_status = ? WHERE id = ?").run(
          newBal,
          newBal === 0 ? "paid" : "partial",
          originalSaleId
        );
      }
      const remCheck = tx.prepare("SELECT COALESCE(SUM(quantity - returned_qty), 0) AS left_qty FROM sale_items WHERE sale_id = ?").get(originalSaleId);
      tx.prepare("UPDATE sales SET status = ? WHERE id = ?").run(
        remCheck.left_qty <= 0 ? "returned" : "partially_returned",
        originalSaleId
      );
      if (actualRefunded > 0) {
        if (effectiveMethod === "cash") {
          recordCashMovement({
            type: "refund",
            amount: actualRefunded,
            direction: "out",
            description: `Return Refund ${returnNo} (${sale.invoice_no})`,
            referenceType: "return",
            referenceId: returnId,
            userId: req.user?.id,
            userName: req.user?.full_name || ""
          });
        } else if (effectiveMethod === "store_credit" && sale.customer_id) {
          tx.prepare("UPDATE customers SET store_credit = ROUND(store_credit + ?, 2) WHERE id = ?").run(
            actualRefunded,
            sale.customer_id
          );
        }
      }
      return tx.prepare("SELECT * FROM returns WHERE id = ?").get(returnId);
    });
    logActivity(
      req.user,
      "returns.create",
      "return",
      created.return_no,
      `Refund total: ${created.total_refund} (debt: ${created.debt_applied}, refunded: ${created.actual_refunded})`
    );
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === "DUPLICATE_RETURN") {
      res.status(409).json({ error: "This return has already been processed." });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : "Return failed" });
  }
});
operationsRouter.post("/returns/exchange", requireAuth, requirePerm("returns.manage"), (req, res) => {
  const b = req.body || {};
  const originalSaleId = Number(b.original_sale_id);
  const returnItems = Array.isArray(b.return_items) ? b.return_items : [];
  const replacementItems = Array.isArray(b.replacement_items) ? b.replacement_items : [];
  const idempotencyKey = String(b.idempotency_key || "").trim() || null;
  if (!originalSaleId || returnItems.length === 0 || replacementItems.length === 0) {
    res.status(400).json({ error: "Original sale, at least one returned item, and at least one replacement item are required." });
    return;
  }
  try {
    const result = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM returns WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("DUPLICATE_EXCHANGE");
      }
      const settings = getAllSettings();
      const allowNegative = Boolean(settings.allow_negative_stock);
      const sale = tx.prepare("SELECT * FROM sales WHERE id = ?").get(originalSaleId);
      if (!sale) throw new Error("Original sale not found.");
      if (sale.status === "cancelled") throw new Error("Cannot exchange a cancelled sale.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const returnNo = nextDocNo("return", "EXC");
      const diffMethod = ["cash", "card", "transfer", "store_credit", "none"].includes(String(b.payment_method || "cash")) ? String(b.payment_method || "cash") : "cash";
      let returnTotal = 0;
      const retLines = [];
      for (const raw of returnItems) {
        const si = tx.prepare("SELECT * FROM sale_items WHERE id = ? AND sale_id = ?").get(Number(raw.sale_item_id), originalSaleId);
        if (!si) throw new Error("Sale item not found.");
        const qty = round2(Number(raw.quantity) || 0);
        const maxRet = round2(si.quantity - si.returned_qty);
        if (qty <= 0 || qty > maxRet) {
          throw new Error(`Invalid return quantity for "${si.product_name}". Max: ${maxRet}`);
        }
        if (si.device_id) {
          const dev = tx.prepare("SELECT id, status FROM phone_devices WHERE id = ?").get(si.device_id);
          if (!dev || dev.status !== "sold") {
            throw new Error(`Device IMEI ${si.imei || si.device_id} is not in sold state.`);
          }
        }
        const netUnit = computeSaleItemNetUnit(tx, originalSaleId, Number(sale.sale_discount) || 0, si);
        const condition = raw.condition === "damaged" ? "damaged" : "good";
        returnTotal = round2(returnTotal + qty * netUnit);
        retLines.push({
          sale_item_id: si.id,
          product_id: si.product_id,
          device_id: si.device_id,
          imei: si.imei || "",
          product_name: si.product_name,
          qty,
          unit_price: netUnit,
          cost_price: si.cost_price,
          condition
        });
      }
      let exchangeTotal = 0;
      const repLines = [];
      for (const raw of replacementItems) {
        const qty = round2(Number(raw.quantity) || 0);
        if (qty <= 0) throw new Error("Replacement quantity must be positive.");
        const p = tx.prepare("SELECT * FROM products WHERE id = ?").get(Number(raw.product_id));
        if (!p) throw new Error("Replacement product not found.");
        let deviceId = raw.device_id ? Number(raw.device_id) : null;
        let imei = "";
        let unitCost = p.purchase_price;
        let warrantyMonths = Number(p.warranty_months) || 0;
        if (deviceId) {
          const dev = tx.prepare("SELECT id, imei, status, purchase_price, warranty_months FROM phone_devices WHERE id = ? AND product_id = ?").get(deviceId, p.id);
          if (!dev || dev.status !== "in_stock") {
            throw new Error(`Replacement device IMEI is not available in stock.`);
          }
          if (qty !== 1) throw new Error("IMEI-tracked phone replacement must have quantity 1.");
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
          warranty_months: warrantyMonths
        });
      }
      for (const line of retLines) {
        tx.prepare("UPDATE sale_items SET returned_qty = ROUND(returned_qty + ?, 2) WHERE id = ?").run(
          line.qty,
          line.sale_item_id
        );
        const p = tx.prepare("SELECT quantity FROM products WHERE id = ?").get(line.product_id);
        if (line.condition === "good") {
          const newQty = round2(p.quantity + line.qty);
          tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(newQty, now, line.product_id);
          const consumptions = tx.prepare("SELECT batch_id, qty FROM sale_item_batch_consumptions WHERE sale_item_id = ? ORDER BY id DESC").all(line.sale_item_id);
          let left = line.qty;
          for (const c of consumptions) {
            if (left <= 0) break;
            const take = Math.min(left, c.qty);
            tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty + ?, 2) WHERE id = ?").run(take, c.batch_id);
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
          ).run(line.product_id, line.product_name, line.qty, p.quantity, newQty, `Exchange return ${returnNo} (${sale.invoice_no})`, req.user?.id ?? null, req.user?.full_name || "", now);
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'in_stock', sale_id = NULL, customer_id = NULL WHERE id = ?").run(line.device_id);
          }
        } else {
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_damaged', 0, ?, ?, ?, 'exchange', NULL, ?, ?, ?)`
          ).run(line.product_id, line.product_name, p.quantity, p.quantity, `Damaged exchange return ${returnNo} \u2014 NOT restocked`, req.user?.id ?? null, req.user?.full_name || "", now);
          if (line.device_id) {
            tx.prepare("UPDATE phone_devices SET status = 'damaged' WHERE id = ?").run(line.device_id);
          }
        }
        if (line.imei) {
          tx.prepare(
            "UPDATE warranties SET status = 'void', notes = notes || ? WHERE source_type = 'sale' AND source_id = ? AND imei = ? AND status = 'active'"
          ).run(`
[VOIDED by exchange ${returnNo}]`, originalSaleId, line.imei);
        }
      }
      const remCheck = tx.prepare("SELECT COALESCE(SUM(quantity - returned_qty), 0) AS left_qty FROM sale_items WHERE sale_id = ?").get(originalSaleId);
      tx.prepare("UPDATE sales SET status = ? WHERE id = ?").run(
        remCheck.left_qty <= 0 ? "returned" : "partially_returned",
        originalSaleId
      );
      const exInvoiceNo = nextDocNo("sale", String(settings.invoice_prefix || "INV"));
      const diff = round2(exchangeTotal - returnTotal);
      const exSaleInfo = tx.prepare(
        `INSERT INTO sales
           (invoice_no, customer_id, customer_name, customer_phone, subtotal, item_discount_total, sale_discount,
            tax_rate, tax_amount, total, paid_amount, remaining_balance, payment_status, status, notes, user_id, cashier_name, created_at)
           VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, 0, 'paid', 'completed', ?, ?, ?, ?)`
      ).run(
        exInvoiceNo,
        sale.customer_id,
        sale.customer_name,
        sale.customer_phone,
        exchangeTotal,
        exchangeTotal,
        exchangeTotal,
        `Exchange ${returnNo} from ${sale.invoice_no}`,
        req.user?.id ?? null,
        req.user?.full_name || "",
        now
      );
      const exSaleId = Number(exSaleInfo.lastInsertRowid);
      for (const rl of repLines) {
        const batches = tx.prepare(
          `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = 'product' AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
        ).all(rl.product_id);
        const fifo = computeFifoConsumption(batches, rl.qty, rl.cost_price);
        const effCost = rl.device_id && rl.cost_price > 0 ? rl.cost_price : batches.length > 0 ? fifo.unit_cost : rl.cost_price;
        const siInfo = tx.prepare(
          `INSERT INTO sale_items
             (sale_id, product_id, device_id, imei, sku, barcode, product_name, quantity, unit_price, cost_price, discount, tax_amount, total, warranty_months, returned_qty)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 0)`
        ).run(exSaleId, rl.product_id, rl.device_id, rl.imei, rl.sku, rl.barcode, rl.product_name, rl.qty, rl.unit_price, effCost, round2(rl.unit_price * rl.qty), rl.warranty_months);
        const newSiId = Number(siInfo.lastInsertRowid);
        for (const slice of fifo.slices) {
          tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?").run(slice.qty, slice.batch_id);
          tx.prepare("INSERT INTO sale_item_batch_consumptions (sale_item_id, batch_id, qty, unit_cost) VALUES (?, ?, ?, ?)").run(newSiId, slice.batch_id, slice.qty, slice.unit_cost);
        }
        const curP = tx.prepare("SELECT quantity FROM products WHERE id = ?").get(rl.product_id);
        const freshQty = round2(curP.quantity - rl.qty);
        if (!allowNegative && freshQty < 0) {
          throw new Error(`Insufficient stock for replacement "${rl.product_name}".`);
        }
        tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(freshQty, now, rl.product_id);
        tx.prepare(
          `INSERT INTO inventory_movements
           (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
           VALUES ('product', ?, ?, 'sale', ?, ?, ?, ?, 'sale', ?, ?, ?, ?)`
        ).run(rl.product_id, rl.product_name, -rl.qty, curP.quantity, freshQty, `Exchange Sale ${exInvoiceNo} (${returnNo})`, exSaleId, req.user?.id ?? null, req.user?.full_name || "", now);
        if (rl.device_id) {
          tx.prepare("UPDATE phone_devices SET status = 'sold', sale_id = ?, customer_id = ?, sale_date = ? WHERE id = ?").run(exSaleId, sale.customer_id, now.slice(0, 10), rl.device_id);
        }
        if (rl.warranty_months > 0) {
          const endDate = addMonths(now, rl.warranty_months);
          const durationDays = Math.round((new Date(endDate).getTime() - new Date(now).getTime()) / (1e3 * 60 * 60 * 24));
          tx.prepare(
            `INSERT INTO warranties
             (warranty_no, type, source_type, source_id, source_no, customer_id, customer_name, customer_phone,
              item_name, imei, start_date, end_date, duration_days, status, notes, created_at)
             VALUES (?, 'product', 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '', ?)`
          ).run(nextDocNo("warranty", "WRN"), exSaleId, exInvoiceNo, sale.customer_id, sale.customer_name, sale.customer_phone, rl.product_name, rl.imei, now.slice(0, 10), endDate.slice(0, 10), durationDays, now);
        }
      }
      let debtApplied = 0;
      let actualRefunded = 0;
      let cashReceived = 0;
      let storedMethod = "none";
      if (diff > 0) {
        storedMethod = diffMethod === "none" ? "cash" : diffMethod;
        cashReceived = storedMethod === "cash" ? diff : 0;
        tx.prepare(
          `INSERT INTO payments
           (payment_no, party_type, party_id, party_name, reference_type, reference_id, reference_no,
            amount, method, split_group, notes, user_id, user_name, created_at)
           VALUES (?, 'customer', ?, ?, 'sale', ?, ?, ?, ?, '', ?, ?, ?, ?)`
        ).run(nextDocNo("payment", "PAY"), sale.customer_id, sale.customer_name, exSaleId, exInvoiceNo, diff, storedMethod, `Exchange difference ${returnNo}`, req.user?.id ?? null, req.user?.full_name || "", now);
        if (storedMethod === "cash") {
          recordCashMovement({
            type: "sale",
            amount: diff,
            direction: "in",
            description: `Exchange Diff In ${returnNo} (${exInvoiceNo})`,
            referenceType: "exchange",
            referenceId: exSaleId,
            userId: req.user?.id,
            userName: req.user?.full_name || ""
          });
        }
      } else if (diff < 0) {
        const creditDue = round2(Math.abs(diff));
        debtApplied = round2(Math.min(creditDue, Math.max(0, Number(sale.remaining_balance) || 0)));
        const remAfterDebt = round2(Math.max(0, creditDue - debtApplied));
        const actualPaid = getSaleActualPaid(tx, originalSaleId, sale.paid_amount);
        const priorRef = getSalePriorActualRefunded(tx, originalSaleId);
        actualRefunded = round2(Math.min(remAfterDebt, Math.max(0, actualPaid - priorRef)));
        storedMethod = actualRefunded > 0 ? diffMethod === "none" ? "cash" : diffMethod : debtApplied > 0 ? "debt_adjust" : "none";
        if (debtApplied > 0) {
          const newBal = round2(Math.max(0, sale.remaining_balance - debtApplied));
          tx.prepare("UPDATE sales SET remaining_balance = ?, payment_status = ? WHERE id = ?").run(newBal, newBal === 0 ? "paid" : "partial", originalSaleId);
        }
        if (actualRefunded > 0) {
          if (storedMethod === "store_credit" && !sale.customer_id) {
            throw new Error("Store credit refund requires a registered customer.");
          }
          if (storedMethod === "cash") {
            recordCashMovement({
              type: "refund",
              amount: actualRefunded,
              direction: "out",
              description: `Exchange Refund Out ${returnNo} (${sale.invoice_no})`,
              referenceType: "exchange",
              referenceId: exSaleId,
              userId: req.user?.id,
              userName: req.user?.full_name || ""
            });
          } else if (storedMethod === "store_credit" && sale.customer_id) {
            tx.prepare("UPDATE customers SET store_credit = ROUND(store_credit + ?, 2) WHERE id = ?").run(actualRefunded, sale.customer_id);
          }
        }
      }
      const retInfo = tx.prepare(
        `INSERT INTO returns
           (return_no, type, original_sale_id, original_invoice_no, customer_id, party_name,
            reason, total_refund, debt_applied, actual_refunded, exchange_diff, cash_received,
            refund_method, exchange_sale_id, exchange_total, notes, idempotency_key, user_id, user_name, created_at)
           VALUES (?, 'exchange', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        returnNo,
        originalSaleId,
        sale.invoice_no,
        sale.customer_id,
        sale.customer_name,
        String(b.reason || "Customer exchange").trim(),
        returnTotal,
        debtApplied,
        actualRefunded,
        diff,
        cashReceived,
        storedMethod,
        exSaleId,
        exchangeTotal,
        String(b.notes || "").trim(),
        idempotencyKey,
        req.user?.id ?? null,
        req.user?.full_name || "",
        now
      );
      const returnId = Number(retInfo.lastInsertRowid);
      for (const line of retLines) {
        tx.prepare(
          `INSERT INTO return_items
           (return_id, item_type, item_id, sale_item_id, device_id, item_name, quantity, unit_price, cost_price, condition, restocked)
           VALUES (?, 'product', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(returnId, line.product_id, line.sale_item_id, line.device_id, line.product_name, line.qty, line.unit_price, line.cost_price, line.condition, line.condition === "good" ? 1 : 0);
      }
      return {
        exchange: tx.prepare("SELECT * FROM returns WHERE id = ?").get(returnId),
        replacementSale: tx.prepare("SELECT * FROM sales WHERE id = ?").get(exSaleId)
      };
    });
    logActivity(
      req.user,
      "returns.exchange",
      "return",
      result.exchange.return_no
    );
    res.status(201).json(result.exchange);
  } catch (err) {
    if (err instanceof Error && err.message === "DUPLICATE_EXCHANGE") {
      res.status(409).json({ error: "This exchange has already been processed." });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : "Exchange failed" });
  }
});
operationsRouter.post("/returns/supplier", requireAuth, requirePerm("returns.manage"), (req, res) => {
  const b = req.body || {};
  const purchaseId = Number(b.original_purchase_id);
  const items = Array.isArray(b.items) ? b.items : [];
  const requestedCashReceived = Math.max(0, round2(Number(b.cash_received) || 0));
  const idempotencyKey = String(b.idempotency_key || "").trim() || null;
  if (!purchaseId || items.length === 0) {
    res.status(400).json({ error: "Original purchase and at least one item are required." });
    return;
  }
  try {
    const created = withTransaction((tx) => {
      if (idempotencyKey) {
        const dup = tx.prepare("SELECT id FROM returns WHERE idempotency_key = ?").get(idempotencyKey);
        if (dup) throw new Error("DUPLICATE_SUPPLIER_RETURN");
      }
      const purchase = tx.prepare("SELECT * FROM purchases WHERE id = ?").get(purchaseId);
      if (!purchase) throw new Error("Original purchase not found.");
      if (purchase.status === "cancelled") throw new Error("Cannot return a cancelled purchase.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const returnNo = nextDocNo("return", "SRT");
      let totalReturnValue = 0;
      const prepared = [];
      for (const raw of items) {
        const pi = tx.prepare("SELECT * FROM purchase_items WHERE id = ? AND purchase_id = ?").get(Number(raw.purchase_item_id), purchaseId);
        if (!pi) throw new Error("Purchase line item not found.");
        const qty = round2(Number(raw.quantity) || 0);
        const maxByPurchase = round2(pi.quantity - (Number(pi.returned_qty) || 0));
        if (qty <= 0 || qty > maxByPurchase) {
          throw new Error(`Invalid supplier return qty for "${pi.item_name}". Max from invoice: ${maxByPurchase}`);
        }
        const availQty = pi.item_type === "product" ? tx.prepare("SELECT quantity FROM products WHERE id = ?").get(pi.item_id)?.quantity ?? 0 : tx.prepare("SELECT available_qty FROM spare_parts WHERE id = ?").get(pi.item_id)?.available_qty ?? 0;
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
          unit_cost: pi.unit_cost
        });
      }
      const debtApplied = round2(Math.min(totalReturnValue, Math.max(0, Number(purchase.remaining_balance) || 0)));
      const maxCashRefund = round2(Math.max(0, totalReturnValue - debtApplied));
      const cashReceived = round2(Math.min(requestedCashReceived, maxCashRefund));
      const refundMethod = cashReceived > 0 ? "cash" : debtApplied > 0 ? "debt_adjust" : "none";
      const retInfo = tx.prepare(
        `INSERT INTO returns
           (return_no, type, original_purchase_id, original_invoice_no, supplier_id, party_name,
            reason, total_refund, debt_applied, actual_refunded, exchange_diff, cash_received,
            refund_method, notes, idempotency_key, user_id, user_name, created_at)
           VALUES (?, 'purchase_return', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        returnNo,
        purchaseId,
        purchase.invoice_no,
        purchase.supplier_id,
        purchase.supplier_name,
        String(b.reason || "Supplier return").trim(),
        totalReturnValue,
        debtApplied,
        cashReceived,
        cashReceived,
        refundMethod,
        String(b.notes || "").trim(),
        idempotencyKey,
        req.user?.id ?? null,
        req.user?.full_name || "",
        now
      );
      const returnId = Number(retInfo.lastInsertRowid);
      for (const line of prepared) {
        tx.prepare("UPDATE purchase_items SET returned_qty = ROUND(returned_qty + ?, 2) WHERE id = ?").run(
          line.qty,
          line.purchase_item_id
        );
        tx.prepare(
          `INSERT INTO return_items
           (return_id, item_type, item_id, purchase_item_id, item_name, quantity, unit_price, cost_price, condition, restocked)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'good', 0)`
        ).run(returnId, line.item_type, line.item_id, line.purchase_item_id, line.item_name, line.qty, line.unit_cost, line.unit_cost);
        const batches = tx.prepare(
          `SELECT id, remaining_qty, unit_cost FROM stock_batches
             WHERE item_type = ? AND item_id = ? AND remaining_qty > 0
             ORDER BY created_at ASC, id ASC`
        ).all(line.item_type, line.item_id);
        const fifo = computeFifoConsumption(batches, line.qty, line.unit_cost);
        for (const slice of fifo.slices) {
          tx.prepare("UPDATE stock_batches SET remaining_qty = ROUND(remaining_qty - ?, 2) WHERE id = ?").run(
            slice.qty,
            slice.batch_id
          );
        }
        if (line.item_type === "product") {
          const p = tx.prepare("SELECT quantity FROM products WHERE id = ?").get(line.item_id);
          const newQty = round2(p.quantity - line.qty);
          tx.prepare("UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?").run(newQty, now, line.item_id);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('product', ?, ?, 'return_supplier', ?, ?, ?, ?, 'supplier_return', ?, ?, ?, ?)`
          ).run(line.item_id, line.item_name, -line.qty, p.quantity, newQty, `Supplier return ${returnNo} (${purchase.invoice_no})`, returnId, req.user?.id ?? null, req.user?.full_name || "", now);
        } else {
          const sp = tx.prepare("SELECT available_qty FROM spare_parts WHERE id = ?").get(line.item_id);
          const newQty = round2(sp.available_qty - line.qty);
          tx.prepare("UPDATE spare_parts SET available_qty = ?, updated_at = ? WHERE id = ?").run(newQty, now, line.item_id);
          tx.prepare(
            `INSERT INTO inventory_movements
             (item_type, item_id, item_name, movement_type, quantity_change, previous_qty, new_qty, reason, reference_type, reference_id, user_id, user_name, created_at)
             VALUES ('spare_part', ?, ?, 'return_supplier', ?, ?, ?, ?, 'supplier_return', ?, ?, ?, ?)`
          ).run(line.item_id, line.item_name, -line.qty, sp.available_qty, newQty, `Supplier return ${returnNo} (${purchase.invoice_no})`, returnId, req.user?.id ?? null, req.user?.full_name || "", now);
        }
      }
      if (debtApplied > 0) {
        const newBal = round2(Math.max(0, purchase.remaining_balance - debtApplied));
        tx.prepare("UPDATE purchases SET remaining_balance = ?, payment_status = ? WHERE id = ?").run(
          newBal,
          newBal === 0 ? "paid" : "partial",
          purchaseId
        );
      }
      if (cashReceived > 0) {
        recordCashMovement({
          type: "supplier_refund",
          amount: cashReceived,
          direction: "in",
          description: `Supplier Refund ${returnNo} (${purchase.invoice_no} \u2014 ${purchase.supplier_name})`,
          referenceType: "supplier_return",
          referenceId: returnId,
          userId: req.user?.id,
          userName: req.user?.full_name || ""
        });
      }
      return tx.prepare("SELECT * FROM returns WHERE id = ?").get(returnId);
    });
    logActivity(
      req.user,
      "returns.supplier",
      "return",
      created.return_no,
      `Supplier return value: ${created.total_refund}`
    );
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && err.message === "DUPLICATE_SUPPLIER_RETURN") {
      res.status(409).json({ error: "This supplier return has already been processed." });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : "Supplier return failed" });
  }
});

// server/routes/financeReports.ts
import { Router as Router4 } from "express";
var financeReportsRouter = Router4();
financeReportsRouter.get("/warranties", requireAuth, requirePerm("warranties.view"), (req, res) => {
  const db = getDb();
  const q = String(req.query.q || "").trim();
  const statusFilter = String(req.query.status || "").trim();
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  db.prepare(
    "UPDATE warranties SET status = 'expired' WHERE status = 'active' AND end_date < ?"
  ).run(today);
  const where = [];
  const params = [];
  if (q) {
    where.push(
      "(warranty_no LIKE ? OR source_no LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR item_name LIKE ? OR imei LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (statusFilter) {
    where.push("status = ?");
    params.push(statusFilter);
  }
  const rows = db.prepare(
    `SELECT * FROM warranties ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 300`
  ).all(...params);
  res.json(
    rows.map((w) => ({
      ...w,
      claims: db.prepare("SELECT * FROM warranty_claims WHERE warranty_id = ? ORDER BY id DESC").all(Number(w.id))
    }))
  );
});
financeReportsRouter.post("/warranties/:id/claims", requireAuth, requirePerm("warranties.manage"), (req, res) => {
  const db = getDb();
  const warrantyId = Number(req.params.id);
  const issue = String(req.body?.issue_description || "").trim();
  if (!issue) {
    res.status(400).json({ error: "Issue description is required." });
    return;
  }
  const w = db.prepare("SELECT * FROM warranties WHERE id = ?").get(warrantyId);
  if (!w) {
    res.status(404).json({ error: "Warranty not found." });
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const claimNo = nextDocNo("claim", "CLM");
  const info = db.prepare(
    `INSERT INTO warranty_claims (warranty_id, claim_no, issue_description, resolution, status, user_id, user_name, created_at)
       VALUES (?, ?, ?, '', 'open', ?, ?, ?)`
  ).run(warrantyId, claimNo, issue, req.user?.id ?? null, req.user?.full_name || "", now);
  db.prepare("UPDATE warranties SET status = 'claimed' WHERE id = ?").run(warrantyId);
  logActivity(req.user, "warranties.claim", "warranty", warrantyId, claimNo);
  res.status(201).json(db.prepare("SELECT * FROM warranty_claims WHERE id = ?").get(Number(info.lastInsertRowid)));
});
financeReportsRouter.put("/warranty-claims/:id", requireAuth, requirePerm("warranties.manage"), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const status = ["open", "in_progress", "resolved", "rejected"].includes(req.body?.status) ? req.body.status : "open";
  const resolution = String(req.body?.resolution || "").trim();
  const resolvedAt = ["resolved", "rejected"].includes(status) ? (/* @__PURE__ */ new Date()).toISOString() : null;
  db.prepare("UPDATE warranty_claims SET status = ?, resolution = ?, resolved_at = ? WHERE id = ?").run(
    status,
    resolution,
    resolvedAt,
    id
  );
  res.json(db.prepare("SELECT * FROM warranty_claims WHERE id = ?").get(id));
});
financeReportsRouter.get("/cash/status", requireAuth, requirePerm("cash.manage"), (_req, res) => {
  const db = getDb();
  const activeSession = db.prepare("SELECT * FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
  const sessions = db.prepare("SELECT * FROM cash_sessions ORDER BY id DESC LIMIT 50").all();
  const movements = activeSession ? db.prepare("SELECT * FROM cash_movements WHERE session_id = ? ORDER BY id DESC LIMIT 200").all(activeSession.id) : db.prepare("SELECT * FROM cash_movements ORDER BY id DESC LIMIT 50").all();
  res.json({ activeSession: activeSession || null, sessions, movements });
});
financeReportsRouter.post("/cash/open", requireAuth, requirePerm("cash.manage"), (req, res) => {
  const openingBalance = Math.max(0, round2(req.body?.opening_balance || 0));
  try {
    const session = withTransaction((tx) => {
      const open = tx.prepare("SELECT id FROM cash_sessions WHERE status = 'open'").get();
      if (open) throw new Error("A cash register session is already open.");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const sessionNo = nextDocNo("cash", "CSH");
      const info = tx.prepare(
        `INSERT INTO cash_sessions
           (session_no, opened_by, opened_by_name, opening_balance, expected_cash, status, notes, opened_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
      ).run(
        sessionNo,
        req.user?.id ?? null,
        req.user?.full_name || "",
        openingBalance,
        openingBalance,
        String(req.body?.notes || "").trim(),
        now
      );
      const id = Number(info.lastInsertRowid);
      if (openingBalance > 0) {
        tx.prepare(
          `INSERT INTO cash_movements
           (session_id, type, amount, direction, description, reference_type, reference_id, user_id, user_name, created_at)
           VALUES (?, 'opening', ?, 'in', 'Opening cash balance', 'cash_session', ?, ?, ?, ?)`
        ).run(id, openingBalance, id, req.user?.id ?? null, req.user?.full_name || "", now);
      }
      return tx.prepare("SELECT * FROM cash_sessions WHERE id = ?").get(id);
    });
    logActivity(req.user, "cash.open", "cash_session", session.session_no);
    res.status(201).json(session);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to open session" });
  }
});
financeReportsRouter.post("/cash/movement", requireAuth, requirePerm("cash.manage"), (req, res) => {
  const type = req.body?.type === "withdrawal" ? "withdrawal" : "addition";
  const amount = round2(Number(req.body?.amount) || 0);
  const description = String(req.body?.description || "").trim();
  if (amount <= 0 || !description) {
    res.status(400).json({ error: "Amount and description are required." });
    return;
  }
  const openSession = getDb().prepare("SELECT id FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
  if (!openSession) {
    res.status(400).json({ error: "Open a cash register session before recording manual cash movements." });
    return;
  }
  recordCashMovement({
    type,
    amount,
    direction: type === "addition" ? "in" : "out",
    description,
    referenceType: "manual",
    userId: req.user?.id,
    userName: req.user?.full_name || ""
  });
  res.status(201).json({ ok: true });
});
financeReportsRouter.post("/cash/close", requireAuth, requirePerm("cash.manage"), (req, res) => {
  const actualCash = Math.max(0, round2(req.body?.actual_cash || 0));
  const notes = String(req.body?.notes || "").trim();
  try {
    const closed = withTransaction((tx) => {
      const s = tx.prepare("SELECT * FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
      if (!s) throw new Error("No open cash register session found.");
      const variance = round2(actualCash - s.expected_cash);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      tx.prepare(
        `UPDATE cash_sessions
         SET closed_by = ?, closed_by_name = ?, actual_cash = ?, variance = ?, status = 'closed', notes = notes || ?, closed_at = ?
         WHERE id = ?`
      ).run(
        req.user?.id ?? null,
        req.user?.full_name || "",
        actualCash,
        variance,
        notes ? `
${notes}` : "",
        now,
        s.id
      );
      return tx.prepare("SELECT * FROM cash_sessions WHERE id = ?").get(s.id);
    });
    logActivity(req.user, "cash.close", "cash_session", closed.session_no);
    res.json(closed);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to close session" });
  }
});
financeReportsRouter.get("/expenses", requireAuth, requirePerm("expenses.view"), (req, res) => {
  const db = getDb();
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  const category = String(req.query.category || "");
  const where = [];
  const params = [];
  if (from) {
    where.push("e.expense_date >= ?");
    params.push(from);
  }
  if (to) {
    where.push("e.expense_date <= ?");
    params.push(to);
  }
  if (category) {
    where.push("e.category = ?");
    params.push(category);
  }
  const rows = db.prepare(
    `SELECT e.*, r.ticket_no AS repair_ticket_no, r.brand AS repair_brand, r.model AS repair_model
       FROM expenses e
       LEFT JOIN repairs r ON r.id = e.repair_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY e.expense_date DESC, e.id DESC
       LIMIT 300`
  ).all(...params);
  res.json(rows);
});
financeReportsRouter.post("/expenses", requireAuth, requirePerm("expenses.manage"), (req, res) => {
  const b = req.body || {};
  const amount = round2(Number(b.amount) || 0);
  const category = String(b.category || "").trim();
  const description = String(b.description || "").trim();
  if (amount <= 0 || !category || !description) {
    res.status(400).json({ error: "Category, description, and positive amount are required." });
    return;
  }
  let receiptUrl = "";
  if (b.receipt_url) {
    try {
      receiptUrl = saveBase64Image(String(b.receipt_url), "exp");
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid receipt image" });
      return;
    }
  }
  const method = ["cash", "card", "transfer", "other"].includes(b.payment_method) ? b.payment_method : "cash";
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const expenseNo = nextDocNo("expense", "EXP");
  const created = withTransaction((tx) => {
    const info = tx.prepare(
      `INSERT INTO expenses
         (expense_no, category, description, amount, payment_method, expense_date, responsible_name, notes, receipt_url, user_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      expenseNo,
      category,
      description,
      amount,
      method,
      String(b.expense_date || now.slice(0, 10)),
      String(b.responsible_name || req.user?.full_name || "").trim(),
      String(b.notes || "").trim(),
      receiptUrl,
      req.user?.id ?? null,
      now
    );
    const id = Number(info.lastInsertRowid);
    if (method === "cash") {
      recordCashMovement({
        type: "expense",
        amount,
        direction: "out",
        description: `Expense ${expenseNo}: ${description}`,
        referenceType: "expense",
        referenceId: id,
        userId: req.user?.id,
        userName: req.user?.full_name || ""
      });
    }
    return tx.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
  });
  logActivity(req.user, "expenses.create", "expense", expenseNo, `${amount} (${category})`);
  res.status(201).json(created);
});
financeReportsRouter.delete("/expenses/:id", requireAuth, requirePerm("expenses.manage"), (req, res) => {
  const id = Number(req.params.id);
  try {
    withTransaction((tx) => {
      const existing = tx.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
      if (!existing) {
        throw new Error("NOT_FOUND");
      }
      if (existing.payment_method === "cash") {
        recordCashMovement({
          type: "addition",
          amount: existing.amount,
          direction: "in",
          description: `Reversed deleted expense ${existing.expense_no}: ${existing.description}`,
          referenceType: "expense_reversal",
          referenceId: existing.id,
          userId: req.user?.id,
          userName: req.user?.full_name || ""
        });
      }
      tx.prepare("DELETE FROM expenses WHERE id = ?").run(id);
    });
    logActivity(req.user, "expenses.delete", "expense", id);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      res.status(404).json({ error: "Expense not found." });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : "Delete failed" });
  }
});
financeReportsRouter.get("/dashboard", requireAuth, (_req, res) => {
  const db = getDb();
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);
  const totalSales = db.prepare("SELECT COALESCE(SUM(total), 0) AS v FROM sales WHERE status != 'cancelled'").get().v;
  const todaySales = db.prepare("SELECT COALESCE(SUM(total), 0) AS v FROM sales WHERE status != 'cancelled' AND substr(created_at, 1, 10) = ?").get(today).v;
  const monthlySales = db.prepare("SELECT COALESCE(SUM(total), 0) AS v FROM sales WHERE status != 'cancelled' AND substr(created_at, 1, 7) = ?").get(monthPrefix).v;
  const salesProfitRow = db.prepare(
    `SELECT COALESCE(SUM((si.quantity - si.returned_qty) * ((si.unit_price * si.quantity - si.discount) / NULLIF(si.quantity, 0) - si.cost_price)), 0) AS gp
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE s.status != 'cancelled'`
  ).get();
  const totalSaleDiscounts = db.prepare(
    `SELECT COALESCE(SUM(
           CASE WHEN agg.gross_net > 0
                THEN s.sale_discount * (agg.kept_net / agg.gross_net)
                ELSE 0
           END
         ), 0) AS v
         FROM sales s
         JOIN (
           SELECT sale_id,
                  SUM(unit_price * quantity - discount) AS gross_net,
                  SUM((quantity - returned_qty) * ((unit_price * quantity - discount) / NULLIF(quantity, 0))) AS kept_net
           FROM sale_items
           GROUP BY sale_id
         ) agg ON agg.sale_id = s.id
         WHERE s.status != 'cancelled'`
  ).get().v;
  const repairProfitRow = db.prepare(
    "SELECT COALESCE(SUM(total_price), 0) AS rev, COALESCE(SUM(parts_cost), 0) AS cost FROM repairs WHERE status NOT IN ('cancelled','failed')"
  ).get();
  const operatingExpenses = round2(
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE category != 'Repair Loss'").get().v || 0
  );
  const repairLosses = round2(
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE category = 'Repair Loss'").get().v || 0
  );
  const totalExpenses = round2(operatingExpenses + repairLosses);
  const totalProfit = round2((salesProfitRow.gp || 0) - (totalSaleDiscounts || 0) + (repairProfitRow.rev || 0) - (repairProfitRow.cost || 0));
  const netProfit = round2(totalProfit - totalExpenses);
  const openCash = db.prepare("SELECT expected_cash FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1").get();
  const cashBalance = openCash ? round2(openCash.expected_cash) : 0;
  const customerDebts = round2(
    (db.prepare("SELECT COALESCE(SUM(remaining_balance), 0) AS v FROM sales WHERE status != 'cancelled'").get().v || 0) + (db.prepare("SELECT COALESCE(SUM(remaining_balance), 0) AS v FROM repairs WHERE status NOT IN ('cancelled','failed')").get().v || 0)
  );
  const supplierDebts = round2(
    db.prepare("SELECT COALESCE(SUM(remaining_balance), 0) AS v FROM purchases WHERE status != 'cancelled'").get().v || 0
  );
  const prodVal = db.prepare(
    `SELECT COALESCE(SUM(sb.remaining_qty * sb.unit_cost), 0) AS v
         FROM stock_batches sb
         JOIN products p ON p.id = sb.item_id
         WHERE sb.item_type = 'product' AND sb.remaining_qty > 0 AND p.status = 'active'`
  ).get().v;
  const partVal = db.prepare(
    `SELECT COALESCE(SUM(sb.remaining_qty * sb.unit_cost), 0) AS v
         FROM stock_batches sb
         JOIN spare_parts sp ON sp.id = sb.item_id
         WHERE sb.item_type = 'spare_part' AND sb.remaining_qty > 0`
  ).get().v;
  const inventoryValue = round2((prodVal || 0) + (partVal || 0));
  const lowStockProducts = db.prepare("SELECT id, name, quantity, min_stock FROM products WHERE status = 'active' AND quantity > 0 AND quantity <= min_stock ORDER BY quantity ASC LIMIT 10").all();
  const outOfStockProducts = db.prepare("SELECT id, name, quantity, min_stock FROM products WHERE status = 'active' AND quantity <= 0 ORDER BY id DESC LIMIT 10").all();
  const lowStockParts = db.prepare("SELECT id, name, available_qty, min_stock FROM spare_parts WHERE available_qty <= min_stock ORDER BY available_qty ASC LIMIT 10").all();
  const pendingRepairs = db.prepare("SELECT COUNT(*) AS c FROM repairs WHERE status NOT IN ('delivered','cancelled','failed')").get().c;
  const completedRepairs = db.prepare("SELECT COUNT(*) AS c FROM repairs WHERE status IN ('ready','delivered')").get().c;
  const chartDays = [];
  for (let i = 13; i >= 0; i--) {
    const d = /* @__PURE__ */ new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const ds = db.prepare("SELECT COALESCE(SUM(total), 0) AS v FROM sales WHERE status != 'cancelled' AND substr(created_at, 1, 10) = ?").get(key).v;
    const dgp = db.prepare(
      `SELECT COALESCE(SUM((si.quantity - si.returned_qty) * ((si.unit_price * si.quantity - si.discount) / NULLIF(si.quantity, 0) - si.cost_price)), 0) AS v
           FROM sale_items si JOIN sales s ON s.id = si.sale_id
           WHERE s.status != 'cancelled' AND substr(s.created_at, 1, 10) = ?`
    ).get(key).v;
    const ddisc = db.prepare(
      `SELECT COALESCE(SUM(
             CASE WHEN agg.gross_net > 0
                  THEN s.sale_discount * (agg.kept_net / agg.gross_net)
                  ELSE 0
             END
           ), 0) AS v
           FROM sales s
           JOIN (
             SELECT sale_id,
                    SUM(unit_price * quantity - discount) AS gross_net,
                    SUM((quantity - returned_qty) * ((unit_price * quantity - discount) / NULLIF(quantity, 0))) AS kept_net
             FROM sale_items
             GROUP BY sale_id
           ) agg ON agg.sale_id = s.id
           WHERE s.status != 'cancelled' AND substr(s.created_at, 1, 10) = ?`
    ).get(key).v;
    const dr = db.prepare("SELECT COALESCE(SUM(total_price), 0) AS rev, COALESCE(SUM(parts_cost), 0) AS cost FROM repairs WHERE status NOT IN ('cancelled','failed') AND substr(created_at, 1, 10) = ?").get(key);
    const de = db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE expense_date = ?").get(key).v;
    chartDays.push({
      date: key.slice(5),
      sales: round2(ds),
      repairs: round2(dr.rev),
      expenses: round2(de),
      profit: round2(dgp - ddisc + dr.rev - dr.cost - de)
    });
  }
  res.json({
    kpis: {
      totalSales: round2(totalSales),
      todaySales: round2(todaySales),
      monthlySales: round2(monthlySales),
      totalProfit,
      netProfit,
      totalExpenses,
      operatingExpenses,
      repairLosses,
      cashBalance,
      hasOpenCashSession: Boolean(openCash),
      customerDebts,
      supplierDebts,
      inventoryValue,
      lowStockCount: db.prepare("SELECT COUNT(*) AS c FROM products WHERE status='active' AND quantity > 0 AND quantity <= min_stock").get().c,
      outOfStockCount: db.prepare("SELECT COUNT(*) AS c FROM products WHERE status='active' AND quantity <= 0").get().c,
      lowPartsCount: db.prepare("SELECT COUNT(*) AS c FROM spare_parts WHERE available_qty <= min_stock").get().c,
      pendingRepairs,
      completedRepairs
    },
    chart: chartDays,
    recentSales: db.prepare("SELECT id, invoice_no, customer_name, total, paid_amount, remaining_balance, payment_status, status, created_at FROM sales ORDER BY id DESC LIMIT 6").all(),
    recentPurchases: db.prepare("SELECT id, invoice_no, supplier_name, total, payment_status, purchase_date FROM purchases ORDER BY id DESC LIMIT 6").all(),
    recentRepairs: db.prepare("SELECT id, ticket_no, customer_name, brand, model, status, total_price, created_at FROM repairs ORDER BY id DESC LIMIT 6").all(),
    alerts: {
      lowStockProducts,
      outOfStockProducts,
      lowStockParts
    }
  });
});
financeReportsRouter.get("/reports", requireAuth, requirePerm("reports.view"), (req, res) => {
  const db = getDb();
  const from = String(req.query.from || "2000-01-01");
  const to = String(req.query.to || "2099-12-31");
  const salesSummary = db.prepare(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(paid_amount), 0) AS collected,
              COALESCE(SUM(remaining_balance), 0) AS credit, COALESCE(SUM(sale_discount + item_discount_total), 0) AS discounts,
              COALESCE(SUM(tax_amount), 0) AS taxes
       FROM sales WHERE status != 'cancelled' AND substr(created_at, 1, 10) BETWEEN ? AND ?`
  ).get(from, to);
  const cogsRow = db.prepare(
    `SELECT COALESCE(SUM((si.quantity - si.returned_qty) * si.cost_price), 0) AS cogs,
              COALESCE(SUM((si.quantity - si.returned_qty) * ((si.unit_price * si.quantity - si.discount) / NULLIF(si.quantity, 0))), 0) AS net_sales
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
       WHERE s.status != 'cancelled' AND substr(s.created_at, 1, 10) BETWEEN ? AND ?`
  ).get(from, to);
  const repairSummary = db.prepare(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total_price), 0) AS revenue, COALESCE(SUM(parts_cost), 0) AS parts_cost,
              COALESCE(SUM(labor_cost), 0) AS labor_revenue, COALESCE(SUM(paid_amount), 0) AS collected
       FROM repairs WHERE status NOT IN ('cancelled','failed') AND substr(created_at, 1, 10) BETWEEN ? AND ?`
  ).get(from, to);
  const failedRepairs = db.prepare(
    `SELECT e.expense_no, e.amount AS loss_amount, e.description, e.expense_date, e.responsible_name,
              r.ticket_no, r.brand, r.model, r.customer_name
       FROM expenses e
       LEFT JOIN repairs r ON r.id = e.repair_id
       WHERE e.category = 'Repair Loss' AND e.expense_date BETWEEN ? AND ?
       ORDER BY e.id DESC`
  ).all(from, to);
  const returnsTotal = db.prepare("SELECT COALESCE(SUM(total_refund), 0) AS v FROM returns WHERE type IN ('sale_return','exchange') AND substr(created_at, 1, 10) BETWEEN ? AND ?").get(from, to).v;
  const operatingExpenses = round2(
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE category != 'Repair Loss' AND expense_date BETWEEN ? AND ?").get(from, to).v || 0
  );
  const repairLosses = round2(
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE category = 'Repair Loss' AND expense_date BETWEEN ? AND ?").get(from, to).v || 0
  );
  const expensesTotal = round2(operatingExpenses + repairLosses);
  const purchasesSummary = db.prepare(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(paid_amount), 0) AS paid,
              COALESCE(SUM(remaining_balance), 0) AS remaining
       FROM purchases WHERE status != 'cancelled' AND purchase_date BETWEEN ? AND ?`
  ).get(from, to);
  const bestSellers = db.prepare(
    `SELECT si.product_id, si.product_name, si.sku,
              SUM(si.quantity - si.returned_qty) AS qty_sold,
              ROUND(SUM((si.quantity - si.returned_qty) * ((si.unit_price * si.quantity - si.discount) / NULLIF(si.quantity, 0))), 2) AS revenue,
              ROUND(SUM((si.quantity - si.returned_qty) * ((si.unit_price * si.quantity - si.discount) / NULLIF(si.quantity, 0) - si.cost_price)), 2) AS profit
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
       WHERE s.status != 'cancelled' AND substr(s.created_at, 1, 10) BETWEEN ? AND ?
       GROUP BY si.product_id
       ORDER BY qty_sold DESC LIMIT 20`
  ).all(from, to);
  const slowMovers = db.prepare(
    `SELECT p.id, p.name, p.sku, p.quantity, p.purchase_price, p.selling_price,
              COALESCE((SELECT SUM(si.quantity - si.returned_qty) FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.product_id = p.id AND s.status != 'cancelled' AND substr(s.created_at, 1, 10) BETWEEN ? AND ?), 0) AS qty_sold
       FROM products p WHERE p.status = 'active' AND p.quantity > 0
       ORDER BY qty_sold ASC, p.quantity DESC LIMIT 20`
  ).all(from, to);
  const techPerformance = db.prepare(
    `SELECT COALESCE(NULLIF(technician_name, ''), 'Unassigned') AS technician,
              COUNT(*) AS tickets,
              SUM(CASE WHEN status IN ('ready','delivered') THEN 1 ELSE 0 END) AS completed,
              ROUND(SUM(total_price), 2) AS revenue,
              ROUND(SUM(total_price - parts_cost), 2) AS profit
        FROM repairs WHERE status NOT IN ('cancelled','failed') AND substr(created_at, 1, 10) BETWEEN ? AND ?
       GROUP BY technician ORDER BY revenue DESC`
  ).all(from, to);
  const employeeSales = db.prepare(
    `SELECT COALESCE(NULLIF(cashier_name, ''), 'Unknown') AS employee,
              COUNT(*) AS sales_count, ROUND(SUM(total), 2) AS revenue
       FROM sales WHERE status != 'cancelled' AND substr(created_at, 1, 10) BETWEEN ? AND ?
       GROUP BY employee ORDER BY revenue DESC`
  ).all(from, to);
  const expensesByCategory = db.prepare(
    "SELECT category, COUNT(*) AS count, ROUND(SUM(amount), 2) AS total FROM expenses WHERE expense_date BETWEEN ? AND ? GROUP BY category ORDER BY total DESC"
  ).all(from, to);
  const dailyBreakdown = db.prepare(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count, ROUND(SUM(total), 2) AS total
       FROM sales WHERE status != 'cancelled' AND substr(created_at, 1, 10) BETWEEN ? AND ?
       GROUP BY day ORDER BY day DESC LIMIT 60`
  ).all(from, to);
  const rangeSaleDiscounts = db.prepare(
    `SELECT COALESCE(SUM(
           CASE WHEN agg.gross_net > 0
                THEN s.sale_discount * (agg.kept_net / agg.gross_net)
                ELSE 0
           END
         ), 0) AS v
         FROM sales s
         JOIN (
           SELECT sale_id,
                  SUM(unit_price * quantity - discount) AS gross_net,
                  SUM((quantity - returned_qty) * ((unit_price * quantity - discount) / NULLIF(quantity, 0))) AS kept_net
           FROM sale_items
           GROUP BY sale_id
         ) agg ON agg.sale_id = s.id
         WHERE s.status != 'cancelled' AND substr(s.created_at, 1, 10) BETWEEN ? AND ?`
  ).get(from, to).v;
  const netSalesAfterDiscount = round2((cogsRow.net_sales || 0) - (rangeSaleDiscounts || 0));
  const grossProfit = round2(netSalesAfterDiscount - cogsRow.cogs + (repairSummary.revenue - repairSummary.parts_cost));
  const netProfit = round2(grossProfit - expensesTotal);
  const inventoryValuation = {
    productsQty: db.prepare("SELECT COALESCE(SUM(quantity), 0) AS v FROM products WHERE status='active'").get().v,
    productsCostValue: round2(
      db.prepare(
        `SELECT COALESCE(SUM(sb.remaining_qty * sb.unit_cost), 0) AS v
             FROM stock_batches sb JOIN products p ON p.id = sb.item_id
             WHERE sb.item_type = 'product' AND sb.remaining_qty > 0 AND p.status = 'active'`
      ).get().v || 0
    ),
    productsRetailValue: round2(db.prepare("SELECT COALESCE(SUM(quantity * selling_price), 0) AS v FROM products WHERE status='active'").get().v),
    sparePartsCostValue: round2(
      db.prepare(
        `SELECT COALESCE(SUM(sb.remaining_qty * sb.unit_cost), 0) AS v
             FROM stock_batches sb JOIN spare_parts sp ON sp.id = sb.item_id
             WHERE sb.item_type = 'spare_part' AND sb.remaining_qty > 0`
      ).get().v || 0
    )
  };
  res.json({
    range: { from, to },
    salesSummary,
    repairSummary,
    failedRepairs,
    purchasesSummary,
    profit: {
      netSales: netSalesAfterDiscount,
      saleDiscounts: round2(rangeSaleDiscounts || 0),
      cogs: round2(cogsRow.cogs),
      returnsTotal: round2(returnsTotal),
      repairRevenue: round2(repairSummary.revenue),
      repairPartsCost: round2(repairSummary.parts_cost),
      grossProfit,
      operatingExpenses,
      repairLosses,
      expensesTotal,
      netProfit
    },
    inventoryValuation,
    bestSellers,
    slowMovers,
    techPerformance,
    employeeSales,
    expensesByCategory,
    dailyBreakdown
  });
});

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path4.dirname(__filename);
var isProd = process.env.NODE_ENV === "production";
var PORT = Number(process.env.PORT) || 3e3;
var HOST = process.env.BIND_HOST || "0.0.0.0";
getDb();
function runAutoBackupIfDue() {
  try {
    const settings = getAllSettings();
    if (!settings.auto_backup_enabled) return;
    const intervalHours = Math.max(1, Number(settings.auto_backup_interval_hours) || 24);
    const db = getDb();
    const userCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
    if (userCount === 0) return;
    const last = db.prepare("SELECT created_at FROM backups ORDER BY id DESC LIMIT 1").get();
    const elapsedMs = last ? Date.now() - new Date(last.created_at).getTime() : Infinity;
    if (elapsedMs >= intervalHours * 3600 * 1e3) {
      createBackup({
        type: "auto",
        createdBy: "Auto Backup",
        notes: `Scheduled backup (${intervalHours}h interval)`
      });
    }
  } catch (err) {
    console.error("[AR Mobile Shop] Auto backup check skipped:", err);
  }
}
runAutoBackupIfDue();
var backupTimer = setInterval(runAutoBackupIfDue, 60 * 60 * 1e3);
backupTimer.unref();
var app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "AR Mobile Shop", dataDir: paths.dataDir });
});
app.use("/api", authUsersRouter);
app.use("/api", catalogRouter);
app.use("/api", operationsRouter);
app.use("/api", financeReportsRouter);
app.use("/api/*", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const candidates = [
      path4.resolve(__dirname, "dist"),
      path4.resolve(__dirname, "..", "dist")
    ];
    const staticRoot = candidates.find((dir) => fs4.existsSync(path4.join(dir, "index.html"))) || candidates[0];
    const indexFile = path4.join(staticRoot, "index.html");
    if (!fs4.existsSync(indexFile)) {
      throw new Error(
        `[AR Mobile Shop] Frontend index.html not found in: ${candidates.join(", ")}`
      );
    }
    app.use(express.static(staticRoot));
    app.get("*", (_req, res) => {
      res.sendFile(indexFile);
    });
  }
  const server = app.listen(PORT, HOST, () => {
    console.log(`[AR Mobile Shop] Server running at http://${HOST}:${PORT} (data: ${paths.dataDir})`);
  });
  const shutdown = () => {
    clearInterval(backupTimer);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 3e3).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
startServer().catch((err) => {
  console.error("[AR Mobile Shop] Fatal startup error:", err);
  closeDb();
  process.exit(1);
});
