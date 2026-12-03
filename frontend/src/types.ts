export type CourierStatus = 'AVAILABLE' | 'DELIVERING' | 'OFFLINE';
export type OrderStatus = 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'COMPLETED' | 'CANCELLED';
export type DeliveryStatus = 'WAITING' | 'IN_TRANSIT' | 'DELIVERED';
export type PaymentMethod = 'CASH' | 'QRIS' | 'TRANSFER';
export type PaymentStatus = 'PAID' | 'UNPAID';
export type MainMenuType = 'baput_packet' | 'gepuk_packet';
export type AlaCarteType = 'none' | 'baput' | 'gepuk';
export type MenuTargetType = 'baput' | 'gepuk' | 'both';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface KosLocation {
  id: string;
  name: string;
  coords: GeoPoint;
  distanceFromKitchenMeters: number;
}

export interface Customer {
  customer_id: number;
  customer_name: string;
  phone_number: string;
  address_text: string;
  location: GeoPoint;
  created_at: string;
}

export interface Courier {
  courier_id: number;
  courier_name: string;
  phone_number: string;
  vehicle_number: string;
  status: CourierStatus;
  created_at: string;
}

export interface Order {
  order_id: number;
  customer_id: number;
  customer_name: string;
  phone_number: string;
  kos_name: string;
  address_text: string;
  items_summary: string;
  menu_type: MainMenuType;
  main_qty: number;
  ala_carte_type: AlaCarteType;
  ala_carte_qty: number;
  add_nasi: boolean;
  add_saos_baput: boolean;
  add_saos_gepuk: boolean;
  special_req: string;
  pay_method: PaymentMethod;
  pay_status: PaymentStatus;
  order_date: string;
  total_price: number;
  order_status: OrderStatus;
}

export interface DeliveryRoute {
  route_id: number;
  order_id: number;
  courier_id: number;
  courier_name: string;
  customer_name: string;
  kos_name: string;
  address_text: string;
  destination_point: GeoPoint;
  route_sequence: number;
  estimated_distance: number;
  distance_from_kitchen: number;
  eta_minutes: number;
  delivery_status: DeliveryStatus;
}

export interface DailyProductionEntry {
  date: string;
  total_produced: number;
}

export interface RawMaterial {
  id: number;
  name: string;
  unit: string;
  current_qty: number;
  min_threshold: number;
  for_menu: MenuTargetType;
}

export interface StockState {
  total_produced_today: number;
  updated_at: string;
  daily_productions: DailyProductionEntry[];
  raw_materials: RawMaterial[];
}

export interface Expense {
  expense_id: number;
  description: string;
  amount: number;
  pay_method: PaymentMethod;
  created_at: string;
}

export interface CashReconciliation {
  date: string;
  real_qris: number | null;
  real_cash: number | null;
  notes: string;
  updated_at: string;
}

export interface UnfulfilledOrder {
  id: number;
  customer: string;
  item: string;
  qty: number;
  reason: 'STOK_HABIS' | 'BELUM_PRODUKSI';
  lost_revenue: number;
  created_at: string;
}

export interface MarketingScheduleItem {
  id: number;
  scheduled_date: string;
  activity: string;
  video_url: string;
  completed: boolean;
  completed_at?: string;
}

export type OperationalStage =
  | 'mulai'
  | 'produksi'
  | 'selesai_produksi'
  | 'start_pengantaran'
  | 'selesai_operasional';

export interface DailyOperationalLog {
  date: string;
  mulai_at: string | null;
  produksi_at: string | null;
  selesai_produksi_at: string | null;
  start_pengantaran_at: string | null;
  selesai_operasional_at: string | null;
}

export interface SopItem {
  id: number;
  instruction: string;
  start_time: string;
  end_time: string;
  done_today: boolean;
}

export interface DashboardSnapshot {
  storage_mode?: 'mysql' | 'json';
  pending_mysql_sync?: boolean;
  kitchen: {
    name: string;
    address: string;
    coords: GeoPoint;
  };
  locations: KosLocation[];
  customers: Customer[];
  couriers: Courier[];
  orders: Order[];
  delivery_routes: DeliveryRoute[];
  stock: StockState;
  expenses: Expense[];
  reconciliations: CashReconciliation[];
  unfulfilled_orders: UnfulfilledOrder[];
  marketing_schedule: MarketingScheduleItem[];
  sop_list: SopItem[];
  operational_logs: DailyOperationalLog[];
}
