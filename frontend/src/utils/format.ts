import type { AlaCarteType, MainMenuType } from '../types';

export function formatIDR(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function getTodayKeyWIB(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function toDateKeyWIB(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return getTodayKeyWIB();
  return getTodayKeyWIB(date);
}

export function formatTimeWIB(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDayDateWIB(isoOrDateKey: string): string {
  const normalized =
    isoOrDateKey.length === 10 ? `${isoOrDateKey}T12:00:00+07:00` : isoOrDateKey;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoOrDateKey;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatShortDateWIB(isoOrDateKey: string): string {
  const normalized =
    isoOrDateKey.length === 10 ? `${isoOrDateKey}T12:00:00+07:00` : isoOrDateKey;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoOrDateKey;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function calculateOrderTotal(params: {
  menuType: MainMenuType;
  mainQty: number;
  alaCarteType: AlaCarteType;
  alaCarteQty: number;
  addNasi: boolean;
  addSaosBaput: boolean;
  addSaosGepuk: boolean;
}): number {
  const unitPrice = params.menuType === 'baput_packet' ? 13000 : 15000;
  let total = Math.max(0, params.mainQty) * unitPrice;

  if (params.alaCarteType === 'baput') {
    total += Math.max(0, params.alaCarteQty) * 10000;
  } else if (params.alaCarteType === 'gepuk') {
    total += Math.max(0, params.alaCarteQty) * 12000;
  }

  if (params.addNasi) total += 3000;
  if (params.addSaosBaput) total += 1000;
  if (params.addSaosGepuk) total += 3000;

  return total;
}
