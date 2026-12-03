import path from 'path';
import type {
  AlaCarteType,
  GeoPoint,
  KosLocation,
  MainMenuType,
  RawMaterial,
} from '../../frontend/src/types.ts';

export const PORT = Number(process.env.PORT) || 3000;
export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'arefood_db.json');

export const KITCHEN_INFO = {
  name: 'Kitchen Are Food',
  address: 'Balun Ijuk, Merawang, Bangka',
  coords: { lat: -2.063645238492834, lng: 106.07591459446306 },
};

export function getTodayKeyWIB(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function daysAgoIso(days: number, hour = 12): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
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

export function buildInitialLocations(): KosLocation[] {
  const raw: Array<{ id: string; name: string; lat: number; lng: number }> = [
    { id: 'ide-kost', name: 'Ide Kost', lat: -2.0642671072716756, lng: 106.07545325454316 },
    { id: 'kos-galeyo', name: 'Kos Galeyo', lat: -2.0631909727918263, lng: 106.07794372145086 },
    { id: 'kos-gloria-1', name: 'Kos Gloria 1', lat: -2.0639681574828135, lng: 106.07861643253501 },
    { id: 'kos-putri-lenny', name: 'Kos Putri Lenny', lat: -2.0645578605213357, lng: 106.07902412827818 },
    { id: 'kos-bali-kencana', name: 'Kos Bali Kencana', lat: -2.063514591614977, lng: 106.0793028944629 },
    { id: 'kos-pelangi-2', name: 'Kos Pelangi 2', lat: -2.0633252946914737, lng: 106.07970453863989 },
    { id: 'wisma-ubebe', name: 'Wisma Ubebe', lat: -2.0626172006064927, lng: 106.07963567189292 },
    { id: 'kost-griya-8', name: 'Kost Griya 8', lat: -2.060697982119365, lng: 106.08159904876132 },
    { id: 'kos-muslimah-1', name: 'Kos Muslimah 1', lat: -2.060095185609925, lng: 106.08121444560227 },
    { id: 'kos-serena', name: 'Kos Serena', lat: -2.067620395353865, lng: 106.08410142329757 },
  ];

  return raw.map((item) => ({
    id: item.id,
    name: item.name,
    coords: { lat: item.lat, lng: item.lng },
    distanceFromKitchenMeters: haversineMeters(KITCHEN_INFO.coords, {
      lat: item.lat,
      lng: item.lng,
    }),
  }));
}

export function defaultRawMaterials(): RawMaterial[] {
  return [
    {
      id: 1,
      name: 'Baput Bubuk',
      unit: 'gram',
      current_qty: 450,
      min_threshold: 150,
      for_menu: 'baput',
    },
    {
      id: 2,
      name: 'Baput Asli (Bawang Putih Segar)',
      unit: 'gram',
      current_qty: 120,
      min_threshold: 200,
      for_menu: 'baput',
    },
    {
      id: 3,
      name: 'Tepung Tapioka',
      unit: 'gram',
      current_qty: 1200,
      min_threshold: 500,
      for_menu: 'both',
    },
  ];
}

export function computeOrderTotal(input: {
  menu_type: MainMenuType;
  main_qty: number;
  ala_carte_type: AlaCarteType;
  ala_carte_qty: number;
  add_nasi: boolean;
  add_saos_baput: boolean;
  add_saos_gepuk: boolean;
}): number {
  const unitPrice = input.menu_type === 'baput_packet' ? 13000 : 15000;
  let total = Math.max(0, input.main_qty) * unitPrice;

  if (input.ala_carte_type === 'baput') {
    total += Math.max(0, input.ala_carte_qty) * 10000;
  } else if (input.ala_carte_type === 'gepuk') {
    total += Math.max(0, input.ala_carte_qty) * 12000;
  }

  if (input.add_nasi) total += 3000;
  if (input.add_saos_baput) total += 1000;
  if (input.add_saos_gepuk) total += 3000;

  return total;
}

export function buildItemsSummary(input: {
  menu_type: MainMenuType;
  main_qty: number;
  ala_carte_type: AlaCarteType;
  ala_carte_qty: number;
  add_nasi: boolean;
  add_saos_baput: boolean;
  add_saos_gepuk: boolean;
}): string {
  const parts: string[] = [];
  if (input.main_qty > 0) {
    parts.push(
      input.menu_type === 'baput_packet'
        ? `Nasi Daun Jeruk + Ayam Baput (${input.main_qty}x)`
        : `Nasi Biasa + Ayam Gepuk (${input.main_qty}x)`
    );
  }
  if (input.ala_carte_type !== 'none' && input.ala_carte_qty > 0) {
    parts.push(
      input.ala_carte_type === 'baput'
        ? `Ayam Baput Saja (${input.ala_carte_qty}x)`
        : `Ayam Gepuk Saja (${input.ala_carte_qty}x)`
    );
  }
  if (input.add_nasi) parts.push('+Nasi');
  if (input.add_saos_baput) parts.push('+Saos Baput');
  if (input.add_saos_gepuk) parts.push('+Saos Gepuk');
  return parts.join(', ');
}
