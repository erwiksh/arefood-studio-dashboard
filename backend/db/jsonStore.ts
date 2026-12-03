import fs from 'fs';
import type {
  Courier,
  DashboardSnapshot,
  Expense,
  MarketingScheduleItem,
  SopItem,
  UnfulfilledOrder,
} from '../../frontend/src/types.ts';
import {
  DATA_DIR,
  DB_PATH,
  KITCHEN_INFO,
  buildInitialLocations,
  defaultRawMaterials,
  getTodayKeyWIB,
} from '../config/constants.ts';
import { recalculateRoutes } from '../services/routeOptimizer.ts';

export function createSeedDatabase(): DashboardSnapshot {
  const now = new Date().toISOString();
  const todayKey = getTodayKeyWIB();
  const locations = buildInitialLocations();

  const couriers: Courier[] = [
    {
      courier_id: 1,
      courier_name: 'Raka Pratama',
      phone_number: '081271001122',
      vehicle_number: 'BN 4521 QR',
      status: 'AVAILABLE',
      created_at: now,
    },
    {
      courier_id: 2,
      courier_name: 'Dimas Saputra',
      phone_number: '085267889900',
      vehicle_number: 'BN 3108 KL',
      status: 'AVAILABLE',
      created_at: now,
    },
  ];

  const snapshot: DashboardSnapshot = {
    kitchen: KITCHEN_INFO,
    locations,
    customers: [],
    couriers,
    orders: [],
    delivery_routes: [],
    stock: {
      total_produced_today: 0,
      updated_at: now,
      daily_productions: [],
      raw_materials: defaultRawMaterials(),
    },
    expenses: [],
    reconciliations: [],
    unfulfilled_orders: [],
    marketing_schedule: [],
    sop_list: [
      {
        id: 1,
        instruction: 'Persiapan bahan, marinasi ayam, & masak Nasi Daun Jeruk segar.',
        start_time: '08:00',
        end_time: '10:00',
        done_today: false,
      },
      {
        id: 2,
        instruction: 'Open PO & penggorengan Ayam Baput/Gepuk kloter makan siang.',
        start_time: '10:30',
        end_time: '14:00',
        done_today: false,
      },
      {
        id: 3,
        instruction:
          'Pengantaran kloter sore/malam sesuai urutan rute GIS terdekat dari kitchen.',
        start_time: '16:30',
        end_time: '20:30',
        done_today: false,
      },
    ],
    operational_logs: [
      {
        date: todayKey,
        mulai_at: null,
        produksi_at: null,
        selesai_produksi_at: null,
        start_pengantaran_at: null,
        selesai_operasional_at: null,
      },
    ],
  };

  recalculateRoutes(snapshot);
  return snapshot;
}

export function ensureTodayOperationalLog(db: DashboardSnapshot): boolean {
  const todayKey = getTodayKeyWIB();
  let changed = false;
  if (!db.operational_logs.some((l) => l.date === todayKey)) {
    db.operational_logs.unshift({
      date: todayKey,
      mulai_at: null,
      produksi_at: null,
      selesai_produksi_at: null,
      start_pengantaran_at: null,
      selesai_operasional_at: null,
    });
    changed = true;
  }
  db.operational_logs.sort((a, b) => b.date.localeCompare(a.date));
  return changed;
}

export function migrateSnapshot(parsed: Partial<DashboardSnapshot>): DashboardSnapshot {
  const seed = createSeedDatabase();
  const todayKey = getTodayKeyWIB();

  const stockRaw = parsed.stock as
    | (DashboardSnapshot['stock'] & { baput_packet?: number; gepuk_packet?: number })
    | undefined;

  const totalProducedToday =
    typeof stockRaw?.total_produced_today === 'number'
      ? stockRaw.total_produced_today
      : 0;

  const dailyProductions = Array.isArray(stockRaw?.daily_productions)
    ? stockRaw.daily_productions
    : [];

  const rawMaterials =
    Array.isArray(stockRaw?.raw_materials) && stockRaw.raw_materials.length > 0
      ? stockRaw.raw_materials
      : defaultRawMaterials();

  const expenses: Expense[] = (parsed.expenses || []).map((e) => ({
    ...e,
    pay_method: e.pay_method || 'CASH',
  }));

  const unfulfilled: UnfulfilledOrder[] = (parsed.unfulfilled_orders || []).map((u) => ({
    ...u,
    qty: typeof u.qty === 'number' && u.qty > 0 ? u.qty : 1,
  }));

  const marketing: MarketingScheduleItem[] = (parsed.marketing_schedule || []).map((m) => ({
    id: m.id,
    scheduled_date: m.scheduled_date || todayKey,
    activity: m.activity,
    video_url: m.video_url || '',
    completed: Boolean(m.completed),
    completed_at: m.completed_at,
  }));

  const sops: SopItem[] = (parsed.sop_list || seed.sop_list).map((s) => ({
    id: s.id,
    instruction: s.instruction,
    start_time: s.start_time || '08:00',
    end_time: s.end_time || '17:00',
    done_today: Boolean(s.done_today),
  }));

  const result: DashboardSnapshot = {
    pending_mysql_sync: Boolean(parsed.pending_mysql_sync),
    kitchen: parsed.kitchen || seed.kitchen,
    locations: parsed.locations || seed.locations,
    customers: parsed.customers || [],
    couriers: parsed.couriers && parsed.couriers.length > 0 ? parsed.couriers : seed.couriers,
    orders: parsed.orders || [],
    delivery_routes: parsed.delivery_routes || [],
    stock: {
      total_produced_today: totalProducedToday,
      updated_at: stockRaw?.updated_at || new Date().toISOString(),
      daily_productions: dailyProductions,
      raw_materials: rawMaterials,
    },
    expenses,
    reconciliations: Array.isArray(parsed.reconciliations) ? parsed.reconciliations : [],
    unfulfilled_orders: unfulfilled,
    marketing_schedule: marketing,
    sop_list: sops,
    operational_logs: Array.isArray(parsed.operational_logs)
      ? parsed.operational_logs
      : [
          {
            date: todayKey,
            mulai_at: null,
            produksi_at: null,
            selesai_produksi_at: null,
            start_pengantaran_at: null,
            selesai_operasional_at: null,
          },
        ],
  };

  recalculateRoutes(result);
  ensureTodayOperationalLog(result);
  return result;
}

export function loadDatabase(): DashboardSnapshot {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedDatabase();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DashboardSnapshot>;
    return migrateSnapshot(parsed);
  } catch {
    const seed = createSeedDatabase();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
}

export function saveDatabase(db: DashboardSnapshot): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}
