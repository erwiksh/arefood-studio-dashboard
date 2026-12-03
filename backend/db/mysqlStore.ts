import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';
import type {
  CashReconciliation,
  Courier,
  Customer,
  DailyOperationalLog,
  DailyProductionEntry,
  DashboardSnapshot,
  DeliveryRoute,
  Expense,
  GeoPoint,
  KosLocation,
  MarketingScheduleItem,
  Order,
  RawMaterial,
  SopItem,
  UnfulfilledOrder,
} from '../../frontend/src/types.ts';

function toMysqlDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function fromMysqlDateTime(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const str = String(val).trim();
  if (!str) return null;
  if (str.includes('T')) return new Date(str).toISOString();
  return new Date(`${str.replace(' ', 'T')}Z`).toISOString();
}

function formatDateKey(val: unknown): string {
  if (val instanceof Date) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(val);
  }
  return String(val).slice(0, 10);
}

function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export class MysqlStore {
  private pool: Pool | null = null;
  private databaseName: string;

  constructor() {
    this.databaseName = process.env.MYSQL_DATABASE || 'arefood_route_db';
  }

  public isConnected(): boolean {
    return this.pool !== null;
  }

  public async tryConnect(): Promise<boolean> {
    const host = process.env.MYSQL_HOST || '127.0.0.1';
    const port = Number(process.env.MYSQL_PORT || 3306);
    const user = process.env.MYSQL_USER || 'root';
    const password = process.env.MYSQL_PASSWORD ?? '';

    try {
      const bootstrapConn = await mysql.createConnection({
        host,
        port,
        user,
        password,
        connectTimeout: 1500,
      });

      await bootstrapConn.query(
        `CREATE DATABASE IF NOT EXISTS \`${this.databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      await bootstrapConn.end();

      this.pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database: this.databaseName,
        waitForConnections: true,
        connectionLimit: 10,
        timezone: 'Z',
      });

      await this.ensureSchema();
      console.log(
        `[MySQL Laragon] Terhubung ke database "${this.databaseName}" di ${host}:${port}`
      );
      return true;
    } catch (err) {
      this.pool = null;
      const msg = err instanceof Error ? err.message : String(err);
      console.log(
        `[Storage Mode] MySQL tidak terdeteksi (${msg}). Menggunakan file lokal data/arefood_db.json.`
      );
      return false;
    }
  }

  private async ensureSchema(): Promise<void> {
    if (!this.pool) return;

    const ddlStatements = [
      `CREATE TABLE IF NOT EXISTS \`customers\` (
        \`customer_id\` INT NOT NULL AUTO_INCREMENT,
        \`customer_name\` VARCHAR(100) NOT NULL,
        \`phone_number\` VARCHAR(15) NOT NULL DEFAULT '-',
        \`address_text\` TEXT NOT NULL,
        \`location\` POINT NOT NULL SRID 4326,
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`customer_id\`),
        SPATIAL INDEX \`idx_customers_location\` (\`location\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`couriers\` (
        \`courier_id\` INT NOT NULL AUTO_INCREMENT,
        \`courier_name\` VARCHAR(100) NOT NULL,
        \`phone_number\` VARCHAR(15) NOT NULL,
        \`vehicle_number\` VARCHAR(15) NOT NULL,
        \`status\` ENUM('AVAILABLE', 'DELIVERING', 'OFFLINE') NOT NULL DEFAULT 'AVAILABLE',
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`courier_id\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`orders\` (
        \`order_id\` INT NOT NULL AUTO_INCREMENT,
        \`customer_id\` INT NOT NULL,
        \`order_date\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`total_price\` DECIMAL(10, 2) NOT NULL,
        \`order_status\` ENUM('PENDING', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
        PRIMARY KEY (\`order_id\`),
        KEY \`fk_orders_customer\` (\`customer_id\`),
        CONSTRAINT \`fk_orders_customer\` FOREIGN KEY (\`customer_id\`) REFERENCES \`customers\` (\`customer_id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`delivery_routes\` (
        \`route_id\` INT NOT NULL AUTO_INCREMENT,
        \`order_id\` INT NOT NULL,
        \`courier_id\` INT NOT NULL,
        \`destination_point\` POINT NOT NULL SRID 4326,
        \`route_sequence\` INT NOT NULL DEFAULT 1,
        \`estimated_distance\` DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
        \`delivery_status\` ENUM('WAITING', 'IN_TRANSIT', 'DELIVERED') NOT NULL DEFAULT 'WAITING',
        PRIMARY KEY (\`route_id\`),
        KEY \`fk_routes_order\` (\`order_id\`),
        KEY \`fk_routes_courier\` (\`courier_id\`),
        SPATIAL INDEX \`idx_routes_destination\` (\`destination_point\`),
        CONSTRAINT \`fk_routes_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`orders\` (\`order_id\`) ON DELETE CASCADE,
        CONSTRAINT \`fk_routes_courier\` FOREIGN KEY (\`courier_id\`) REFERENCES \`couriers\` (\`courier_id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`kos_locations\` (
        \`id\` VARCHAR(100) NOT NULL,
        \`name\` VARCHAR(120) NOT NULL,
        \`location\` POINT NOT NULL SRID 4326,
        \`distance_from_kitchen_meters\` INT NOT NULL DEFAULT 0,
        PRIMARY KEY (\`id\`),
        SPATIAL INDEX \`idx_kos_location\` (\`location\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`order_details\` (
        \`order_id\` INT NOT NULL,
        \`kos_name\` VARCHAR(120) NOT NULL,
        \`items_summary\` TEXT NOT NULL,
        \`menu_type\` ENUM('baput_packet', 'gepuk_packet') NOT NULL DEFAULT 'baput_packet',
        \`main_qty\` INT NOT NULL DEFAULT 1,
        \`ala_carte_type\` ENUM('none', 'baput', 'gepuk') NOT NULL DEFAULT 'none',
        \`ala_carte_qty\` INT NOT NULL DEFAULT 0,
        \`add_nasi\` TINYINT(1) NOT NULL DEFAULT 0,
        \`add_saos_baput\` TINYINT(1) NOT NULL DEFAULT 0,
        \`add_saos_gepuk\` TINYINT(1) NOT NULL DEFAULT 0,
        \`special_req\` VARCHAR(255) NOT NULL DEFAULT '-',
        \`pay_method\` ENUM('CASH', 'QRIS', 'TRANSFER') NOT NULL DEFAULT 'CASH',
        \`pay_status\` ENUM('PAID', 'UNPAID') NOT NULL DEFAULT 'PAID',
        PRIMARY KEY (\`order_id\`),
        CONSTRAINT \`fk_order_details_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`orders\` (\`order_id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`daily_productions\` (
        \`prod_date\` DATE NOT NULL,
        \`total_produced\` INT NOT NULL DEFAULT 0,
        \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`prod_date\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`raw_materials\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`name\` VARCHAR(120) NOT NULL,
        \`unit\` VARCHAR(30) NOT NULL DEFAULT 'gram',
        \`current_qty\` INT NOT NULL DEFAULT 0,
        \`min_threshold\` INT NOT NULL DEFAULT 0,
        \`for_menu\` ENUM('baput', 'gepuk', 'both') NOT NULL DEFAULT 'both',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`expenses\` (
        \`expense_id\` INT NOT NULL AUTO_INCREMENT,
        \`description\` VARCHAR(255) NOT NULL,
        \`amount\` DECIMAL(10, 2) NOT NULL,
        \`pay_method\` ENUM('CASH', 'QRIS', 'TRANSFER') NOT NULL DEFAULT 'CASH',
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`expense_id\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`cash_reconciliations\` (
        \`recon_date\` DATE NOT NULL,
        \`real_qris\` DECIMAL(10, 2) NULL,
        \`real_cash\` DECIMAL(10, 2) NULL,
        \`notes\` VARCHAR(255) NOT NULL DEFAULT '',
        \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`recon_date\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`unfulfilled_orders\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`customer\` VARCHAR(120) NOT NULL,
        \`item\` VARCHAR(255) NOT NULL,
        \`qty\` INT NOT NULL DEFAULT 1,
        \`reason\` ENUM('STOK_HABIS', 'BELUM_PRODUKSI') NOT NULL DEFAULT 'STOK_HABIS',
        \`lost_revenue\` DECIMAL(10, 2) NOT NULL DEFAULT 0,
        \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`marketing_schedule\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`scheduled_date\` DATE NOT NULL,
        \`activity\` VARCHAR(255) NOT NULL,
        \`video_url\` VARCHAR(500) NOT NULL DEFAULT '',
        \`completed\` TINYINT(1) NOT NULL DEFAULT 0,
        \`completed_at\` TIMESTAMP NULL,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`sop_list\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`instruction\` TEXT NOT NULL,
        \`start_time\` VARCHAR(10) NOT NULL DEFAULT '08:00',
        \`end_time\` VARCHAR(10) NOT NULL DEFAULT '17:00',
        \`done_today\` TINYINT(1) NOT NULL DEFAULT 0,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,

      `CREATE TABLE IF NOT EXISTS \`operational_logs\` (
        \`op_date\` DATE NOT NULL,
        \`mulai_at\` DATETIME NULL,
        \`produksi_at\` DATETIME NULL,
        \`selesai_produksi_at\` DATETIME NULL,
        \`start_pengantaran_at\` DATETIME NULL,
        \`selesai_operasional_at\` DATETIME NULL,
        PRIMARY KEY (\`op_date\`)
      ) ENGINE=InnoDB`,
    ];

    for (const stmt of ddlStatements) {
      await this.pool.query(stmt);
    }
  }

  public async hasSeedData(): Promise<boolean> {
    if (!this.pool) return false;
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM `kos_locations`'
    );
    return Number(rows[0]?.cnt || 0) > 0;
  }

  public async loadSnapshot(
    kitchenInfo: DashboardSnapshot['kitchen'],
    todayKey: string
  ): Promise<DashboardSnapshot | null> {
    if (!this.pool) return null;

    const [locRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id, name, ST_Latitude(location) AS lat, ST_Longitude(location) AS lng, distance_from_kitchen_meters FROM `kos_locations`'
    );
    const locations: KosLocation[] = locRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      coords: { lat: Number(r.lat), lng: Number(r.lng) },
      distanceFromKitchenMeters: Number(r.distance_from_kitchen_meters),
    }));

    const [custRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT customer_id, customer_name, phone_number, address_text, ST_Latitude(location) AS lat, ST_Longitude(location) AS lng, created_at FROM `customers` ORDER BY customer_id ASC'
    );
    const customers: Customer[] = custRows.map((r) => ({
      customer_id: Number(r.customer_id),
      customer_name: String(r.customer_name),
      phone_number: String(r.phone_number),
      address_text: String(r.address_text),
      location: { lat: Number(r.lat), lng: Number(r.lng) },
      created_at: fromMysqlDateTime(r.created_at) || new Date().toISOString(),
    }));

    const [courierRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT courier_id, courier_name, phone_number, vehicle_number, status, created_at FROM `couriers` ORDER BY courier_id ASC'
    );
    const couriers: Courier[] = courierRows.map((r) => ({
      courier_id: Number(r.courier_id),
      courier_name: String(r.courier_name),
      phone_number: String(r.phone_number),
      vehicle_number: String(r.vehicle_number),
      status: r.status as Courier['status'],
      created_at: fromMysqlDateTime(r.created_at) || new Date().toISOString(),
    }));

    const [orderRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT
        o.order_id, o.customer_id, o.order_date, o.total_price, o.order_status,
        c.customer_name, c.phone_number, c.address_text,
        d.kos_name, d.items_summary, d.menu_type, d.main_qty, d.ala_carte_type, d.ala_carte_qty,
        d.add_nasi, d.add_saos_baput, d.add_saos_gepuk, d.special_req, d.pay_method, d.pay_status
      FROM \`orders\` o
      JOIN \`customers\` c ON o.customer_id = c.customer_id
      LEFT JOIN \`order_details\` d ON o.order_id = d.order_id
      ORDER BY o.order_date DESC, o.order_id DESC`
    );
    const orders: Order[] = orderRows.map((r) => ({
      order_id: Number(r.order_id),
      customer_id: Number(r.customer_id),
      customer_name: String(r.customer_name),
      phone_number: String(r.phone_number || '-'),
      kos_name: String(r.kos_name || String(r.address_text).split(' (')[0]),
      address_text: String(r.address_text),
      items_summary: String(r.items_summary || 'Paket Are Food'),
      menu_type: (r.menu_type || 'baput_packet') as Order['menu_type'],
      main_qty: Number(r.main_qty ?? 1),
      ala_carte_type: (r.ala_carte_type || 'none') as Order['ala_carte_type'],
      ala_carte_qty: Number(r.ala_carte_qty ?? 0),
      add_nasi: Boolean(r.add_nasi),
      add_saos_baput: Boolean(r.add_saos_baput),
      add_saos_gepuk: Boolean(r.add_saos_gepuk),
      special_req: String(r.special_req || '-'),
      pay_method: (r.pay_method || 'CASH') as Order['pay_method'],
      pay_status: (r.pay_status || 'PAID') as Order['pay_status'],
      order_date: fromMysqlDateTime(r.order_date) || new Date().toISOString(),
      total_price: Number(r.total_price),
      order_status: r.order_status as Order['order_status'],
    }));

    const [routeRows] = await this.pool.query<RowDataPacket[]>(
      `SELECT
        dr.route_id, dr.order_id, dr.courier_id,
        ST_Latitude(dr.destination_point) AS lat, ST_Longitude(dr.destination_point) AS lng,
        dr.route_sequence, dr.estimated_distance, dr.delivery_status,
        cr.courier_name, c.customer_name, c.address_text, d.kos_name
      FROM \`delivery_routes\` dr
      JOIN \`orders\` o ON dr.order_id = o.order_id
      JOIN \`customers\` c ON o.customer_id = c.customer_id
      JOIN \`couriers\` cr ON dr.courier_id = cr.courier_id
      LEFT JOIN \`order_details\` d ON o.order_id = d.order_id
      ORDER BY dr.route_id ASC`
    );
    const delivery_routes: DeliveryRoute[] = routeRows.map((r) => {
      const point = { lat: Number(r.lat), lng: Number(r.lng) };
      const distFromKitchen = haversineMeters(kitchenInfo.coords, point);
      return {
        route_id: Number(r.route_id),
        order_id: Number(r.order_id),
        courier_id: Number(r.courier_id),
        courier_name: String(r.courier_name),
        customer_name: String(r.customer_name),
        kos_name: String(r.kos_name || String(r.address_text).split(' (')[0]),
        address_text: String(r.address_text),
        destination_point: point,
        route_sequence: Number(r.route_sequence),
        estimated_distance: Math.round(Number(r.estimated_distance)),
        distance_from_kitchen: distFromKitchen,
        eta_minutes: Math.max(1, Math.ceil(distFromKitchen / 220)),
        delivery_status: r.delivery_status as DeliveryRoute['delivery_status'],
      };
    });

    const [prodRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT prod_date, total_produced, updated_at FROM `daily_productions` ORDER BY prod_date ASC'
    );
    const daily_productions: DailyProductionEntry[] = prodRows.map((r) => ({
      date: formatDateKey(r.prod_date),
      total_produced: Number(r.total_produced),
    }));
    const todayProd = daily_productions.find((d) => d.date === todayKey);

    const [matRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id, name, unit, current_qty, min_threshold, for_menu FROM `raw_materials` ORDER BY id ASC'
    );
    const raw_materials: RawMaterial[] = matRows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      unit: String(r.unit),
      current_qty: Number(r.current_qty),
      min_threshold: Number(r.min_threshold),
      for_menu: r.for_menu as RawMaterial['for_menu'],
    }));

    const [expRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT expense_id, description, amount, pay_method, created_at FROM `expenses` ORDER BY created_at DESC, expense_id DESC'
    );
    const expenses: Expense[] = expRows.map((r) => ({
      expense_id: Number(r.expense_id),
      description: String(r.description),
      amount: Number(r.amount),
      pay_method: r.pay_method as Expense['pay_method'],
      created_at: fromMysqlDateTime(r.created_at) || new Date().toISOString(),
    }));

    const [reconRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT recon_date, real_qris, real_cash, notes, updated_at FROM `cash_reconciliations` ORDER BY recon_date DESC'
    );
    const reconciliations: CashReconciliation[] = reconRows.map((r) => ({
      date: formatDateKey(r.recon_date),
      real_qris: r.real_qris === null ? null : Number(r.real_qris),
      real_cash: r.real_cash === null ? null : Number(r.real_cash),
      notes: String(r.notes || ''),
      updated_at: fromMysqlDateTime(r.updated_at) || new Date().toISOString(),
    }));

    const [unfRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id, customer, item, qty, reason, lost_revenue, created_at FROM `unfulfilled_orders` ORDER BY created_at DESC, id DESC'
    );
    const unfulfilled_orders: UnfulfilledOrder[] = unfRows.map((r) => ({
      id: Number(r.id),
      customer: String(r.customer),
      item: String(r.item),
      qty: Number(r.qty),
      reason: r.reason as UnfulfilledOrder['reason'],
      lost_revenue: Number(r.lost_revenue),
      created_at: fromMysqlDateTime(r.created_at) || new Date().toISOString(),
    }));

    const [mktRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id, scheduled_date, activity, video_url, completed, completed_at FROM `marketing_schedule` ORDER BY scheduled_date ASC, id ASC'
    );
    const marketing_schedule: MarketingScheduleItem[] = mktRows.map((r) => ({
      id: Number(r.id),
      scheduled_date: formatDateKey(r.scheduled_date),
      activity: String(r.activity),
      video_url: String(r.video_url || ''),
      completed: Boolean(r.completed),
      completed_at: fromMysqlDateTime(r.completed_at) || undefined,
    }));

    const [sopRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id, instruction, start_time, end_time, done_today FROM `sop_list` ORDER BY id ASC'
    );
    const sop_list: SopItem[] = sopRows.map((r) => ({
      id: Number(r.id),
      instruction: String(r.instruction),
      start_time: String(r.start_time),
      end_time: String(r.end_time),
      done_today: Boolean(r.done_today),
    }));

    const [opRows] = await this.pool.query<RowDataPacket[]>(
      'SELECT op_date, mulai_at, produksi_at, selesai_produksi_at, start_pengantaran_at, selesai_operasional_at FROM `operational_logs` ORDER BY op_date DESC'
    );
    const operational_logs: DailyOperationalLog[] = opRows.map((r) => ({
      date: formatDateKey(r.op_date),
      mulai_at: fromMysqlDateTime(r.mulai_at),
      produksi_at: fromMysqlDateTime(r.produksi_at),
      selesai_produksi_at: fromMysqlDateTime(r.selesai_produksi_at),
      start_pengantaran_at: fromMysqlDateTime(r.start_pengantaran_at),
      selesai_operasional_at: fromMysqlDateTime(r.selesai_operasional_at),
    }));

    return {
      storage_mode: 'mysql',
      kitchen: kitchenInfo,
      locations,
      customers,
      couriers,
      orders,
      delivery_routes,
      stock: {
        total_produced_today: todayProd ? todayProd.total_produced : 0,
        updated_at: new Date().toISOString(),
        daily_productions,
        raw_materials,
      },
      expenses,
      reconciliations,
      unfulfilled_orders,
      marketing_schedule,
      sop_list,
      operational_logs,
    };
  }

  public async syncSnapshot(db: DashboardSnapshot): Promise<boolean> {
    if (!this.pool) return false;
    let conn: PoolConnection | null = null;
    try {
      conn = await this.pool.getConnection();
      await conn.beginTransaction();

      for (const loc of db.locations) {
        await conn.query(
          `INSERT INTO \`kos_locations\` (id, name, location, distance_from_kitchen_meters)
           VALUES (?, ?, ST_GeomFromText(CONCAT('POINT(', ?, ' ', ?, ')'), 4326), ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             location = VALUES(location),
             distance_from_kitchen_meters = VALUES(distance_from_kitchen_meters)`,
          [loc.id, loc.name, loc.coords.lat, loc.coords.lng, loc.distanceFromKitchenMeters]
        );
      }

      const routeIds = db.delivery_routes.map((r) => r.route_id);
      if (routeIds.length === 0) {
        await conn.query('DELETE FROM `delivery_routes`');
      } else {
        await conn.query('DELETE FROM `delivery_routes` WHERE route_id NOT IN (?)', [routeIds]);
      }

      const orderIds = db.orders.map((o) => o.order_id);
      if (orderIds.length === 0) {
        await conn.query('DELETE FROM `orders`');
      } else {
        await conn.query('DELETE FROM `orders` WHERE order_id NOT IN (?)', [orderIds]);
      }

      const custIds = db.customers.map((c) => c.customer_id);
      if (custIds.length === 0) {
        await conn.query('DELETE FROM `customers`');
      } else {
        await conn.query('DELETE FROM `customers` WHERE customer_id NOT IN (?)', [custIds]);
      }

      for (const c of db.customers) {
        await conn.query(
          `INSERT INTO \`customers\` (customer_id, customer_name, phone_number, address_text, location, created_at)
           VALUES (?, ?, ?, ?, ST_GeomFromText(CONCAT('POINT(', ?, ' ', ?, ')'), 4326), ?)
           ON DUPLICATE KEY UPDATE
             customer_name = VALUES(customer_name),
             phone_number = VALUES(phone_number),
             address_text = VALUES(address_text),
             location = VALUES(location)`,
          [
            c.customer_id,
            String(c.customer_name || 'Pelanggan').slice(0, 100),
            String(c.phone_number || '-').slice(0, 15),
            c.address_text,
            c.location.lat,
            c.location.lng,
            toMysqlDateTime(c.created_at),
          ]
        );
      }

      const courierIds = db.couriers.map((cr) => cr.courier_id);
      if (courierIds.length === 0) {
        await conn.query('DELETE FROM `couriers`');
      } else {
        await conn.query('DELETE FROM `couriers` WHERE courier_id NOT IN (?)', [courierIds]);
      }

      for (const cr of db.couriers) {
        await conn.query(
          `INSERT INTO \`couriers\` (courier_id, courier_name, phone_number, vehicle_number, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             courier_name = VALUES(courier_name),
             phone_number = VALUES(phone_number),
             vehicle_number = VALUES(vehicle_number),
             status = VALUES(status)`,
          [
            cr.courier_id,
            cr.courier_name,
            cr.phone_number,
            cr.vehicle_number,
            cr.status,
            toMysqlDateTime(cr.created_at),
          ]
        );
      }

      for (const o of db.orders) {
        await conn.query(
          `INSERT INTO \`orders\` (order_id, customer_id, order_date, total_price, order_status)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             customer_id = VALUES(customer_id),
             order_date = VALUES(order_date),
             total_price = VALUES(total_price),
             order_status = VALUES(order_status)`,
          [
            o.order_id,
            o.customer_id,
            toMysqlDateTime(o.order_date),
            o.total_price,
            o.order_status,
          ]
        );

        await conn.query(
          `INSERT INTO \`order_details\`
             (order_id, kos_name, items_summary, menu_type, main_qty, ala_carte_type, ala_carte_qty,
              add_nasi, add_saos_baput, add_saos_gepuk, special_req, pay_method, pay_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             kos_name = VALUES(kos_name),
             items_summary = VALUES(items_summary),
             menu_type = VALUES(menu_type),
             main_qty = VALUES(main_qty),
             ala_carte_type = VALUES(ala_carte_type),
             ala_carte_qty = VALUES(ala_carte_qty),
             add_nasi = VALUES(add_nasi),
             add_saos_baput = VALUES(add_saos_baput),
             add_saos_gepuk = VALUES(add_saos_gepuk),
             special_req = VALUES(special_req),
             pay_method = VALUES(pay_method),
             pay_status = VALUES(pay_status)`,
          [
            o.order_id,
            String(o.kos_name || '-').slice(0, 120),
            o.items_summary,
            o.menu_type,
            o.main_qty,
            o.ala_carte_type,
            o.ala_carte_qty,
            o.add_nasi ? 1 : 0,
            o.add_saos_baput ? 1 : 0,
            o.add_saos_gepuk ? 1 : 0,
            String(o.special_req || '-').slice(0, 255),
            o.pay_method,
            o.pay_status,
          ]
        );
      }

      for (const r of db.delivery_routes) {
        await conn.query(
          `INSERT INTO \`delivery_routes\`
             (route_id, order_id, courier_id, destination_point, route_sequence, estimated_distance, delivery_status)
           VALUES (?, ?, ?, ST_GeomFromText(CONCAT('POINT(', ?, ' ', ?, ')'), 4326), ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             order_id = VALUES(order_id),
             courier_id = VALUES(courier_id),
             destination_point = VALUES(destination_point),
             route_sequence = VALUES(route_sequence),
             estimated_distance = VALUES(estimated_distance),
             delivery_status = VALUES(delivery_status)`,
          [
            r.route_id,
            r.order_id,
            r.courier_id,
            r.destination_point.lat,
            r.destination_point.lng,
            r.route_sequence,
            r.estimated_distance,
            r.delivery_status,
          ]
        );
      }

      const prodDates = db.stock.daily_productions.map((dp) => dp.date);
      if (prodDates.length === 0) {
        await conn.query('DELETE FROM `daily_productions`');
      } else {
        await conn.query('DELETE FROM `daily_productions` WHERE prod_date NOT IN (?)', [prodDates]);
      }
      for (const dp of db.stock.daily_productions) {
        await conn.query(
          `INSERT INTO \`daily_productions\` (prod_date, total_produced)
           VALUES (?, ?)
           ON DUPLICATE KEY UPDATE total_produced = VALUES(total_produced)`,
          [dp.date, dp.total_produced]
        );
      }

      const matIds = db.stock.raw_materials.map((m) => m.id);
      if (matIds.length === 0) {
        await conn.query('DELETE FROM `raw_materials`');
      } else {
        await conn.query('DELETE FROM `raw_materials` WHERE id NOT IN (?)', [matIds]);
      }
      for (const m of db.stock.raw_materials) {
        await conn.query(
          `INSERT INTO \`raw_materials\` (id, name, unit, current_qty, min_threshold, for_menu)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             unit = VALUES(unit),
             current_qty = VALUES(current_qty),
             min_threshold = VALUES(min_threshold),
             for_menu = VALUES(for_menu)`,
          [m.id, m.name, m.unit, m.current_qty, m.min_threshold, m.for_menu]
        );
      }

      const expIds = db.expenses.map((e) => e.expense_id);
      if (expIds.length === 0) {
        await conn.query('DELETE FROM `expenses`');
      } else {
        await conn.query('DELETE FROM `expenses` WHERE expense_id NOT IN (?)', [expIds]);
      }
      for (const e of db.expenses) {
        await conn.query(
          `INSERT INTO \`expenses\` (expense_id, description, amount, pay_method, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             description = VALUES(description),
             amount = VALUES(amount),
             pay_method = VALUES(pay_method)`,
          [
            e.expense_id,
            e.description,
            e.amount,
            e.pay_method,
            toMysqlDateTime(e.created_at),
          ]
        );
      }

      const reconDates = db.reconciliations.map((rec) => rec.date);
      if (reconDates.length === 0) {
        await conn.query('DELETE FROM `cash_reconciliations`');
      } else {
        await conn.query('DELETE FROM `cash_reconciliations` WHERE recon_date NOT IN (?)', [
          reconDates,
        ]);
      }
      for (const rec of db.reconciliations) {
        await conn.query(
          `INSERT INTO \`cash_reconciliations\` (recon_date, real_qris, real_cash, notes, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             real_qris = VALUES(real_qris),
             real_cash = VALUES(real_cash),
             notes = VALUES(notes)`,
          [
            rec.date,
            rec.real_qris,
            rec.real_cash,
            rec.notes,
            toMysqlDateTime(rec.updated_at),
          ]
        );
      }

      const unfIds = db.unfulfilled_orders.map((u) => u.id);
      if (unfIds.length === 0) {
        await conn.query('DELETE FROM `unfulfilled_orders`');
      } else {
        await conn.query('DELETE FROM `unfulfilled_orders` WHERE id NOT IN (?)', [unfIds]);
      }
      for (const u of db.unfulfilled_orders) {
        await conn.query(
          `INSERT INTO \`unfulfilled_orders\` (id, customer, item, qty, reason, lost_revenue, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             customer = VALUES(customer),
             item = VALUES(item),
             qty = VALUES(qty),
             reason = VALUES(reason),
             lost_revenue = VALUES(lost_revenue)`,
          [
            u.id,
            u.customer,
            u.item,
            u.qty,
            u.reason,
            u.lost_revenue,
            toMysqlDateTime(u.created_at),
          ]
        );
      }

      const mktIds = db.marketing_schedule.map((m) => m.id);
      if (mktIds.length === 0) {
        await conn.query('DELETE FROM `marketing_schedule`');
      } else {
        await conn.query('DELETE FROM `marketing_schedule` WHERE id NOT IN (?)', [mktIds]);
      }
      for (const m of db.marketing_schedule) {
        await conn.query(
          `INSERT INTO \`marketing_schedule\` (id, scheduled_date, activity, video_url, completed, completed_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             scheduled_date = VALUES(scheduled_date),
             activity = VALUES(activity),
             video_url = VALUES(video_url),
             completed = VALUES(completed),
             completed_at = VALUES(completed_at)`,
          [
            m.id,
            m.scheduled_date,
            m.activity,
            m.video_url,
            m.completed ? 1 : 0,
            toMysqlDateTime(m.completed_at),
          ]
        );
      }

      const sopIds = db.sop_list.map((s) => s.id);
      if (sopIds.length === 0) {
        await conn.query('DELETE FROM `sop_list`');
      } else {
        await conn.query('DELETE FROM `sop_list` WHERE id NOT IN (?)', [sopIds]);
      }
      for (const s of db.sop_list) {
        await conn.query(
          `INSERT INTO \`sop_list\` (id, instruction, start_time, end_time, done_today)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             instruction = VALUES(instruction),
             start_time = VALUES(start_time),
             end_time = VALUES(end_time),
             done_today = VALUES(done_today)`,
          [s.id, s.instruction, s.start_time, s.end_time, s.done_today ? 1 : 0]
        );
      }

      const opDates = db.operational_logs.map((op) => op.date);
      if (opDates.length === 0) {
        await conn.query('DELETE FROM `operational_logs`');
      } else {
        await conn.query('DELETE FROM `operational_logs` WHERE op_date NOT IN (?)', [opDates]);
      }
      for (const op of db.operational_logs) {
        await conn.query(
          `INSERT INTO \`operational_logs\`
             (op_date, mulai_at, produksi_at, selesai_produksi_at, start_pengantaran_at, selesai_operasional_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             mulai_at = VALUES(mulai_at),
             produksi_at = VALUES(produksi_at),
             selesai_produksi_at = VALUES(selesai_produksi_at),
             start_pengantaran_at = VALUES(start_pengantaran_at),
             selesai_operasional_at = VALUES(selesai_operasional_at)`,
          [
            op.date,
            toMysqlDateTime(op.mulai_at),
            toMysqlDateTime(op.produksi_at),
            toMysqlDateTime(op.selesai_produksi_at),
            toMysqlDateTime(op.start_pengantaran_at),
            toMysqlDateTime(op.selesai_operasional_at),
          ]
        );
      }

      await conn.commit();
      return true;
    } catch (err) {
      if (conn) {
        try {
          await conn.rollback();
        } catch {
          // ignore rollback error on broken connection
        }
      }
      console.error('[MySQL Sync Error]', err);
      return false;
    } finally {
      if (conn) {
        try {
          conn.release();
        } catch {
          // ignore release error
        }
      }
    }
  }
}
