import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  MenuTargetType,
  Order,
  RawMaterial,
  StockState,
  UnfulfilledOrder,
} from '../types';
import {
  formatIDR,
  formatShortDateWIB,
  formatTimeWIB,
  getTodayKeyWIB,
  toDateKeyWIB,
} from '../utils/format';

interface StockViewProps {
  stock: StockState;
  orders: Order[];
  unfulfilledOrders: UnfulfilledOrder[];
  onSaveStock: (payload: { total_produced_today: number; date?: string }) => Promise<void>;
  onAddRawMaterial: (payload: {
    name: string;
    unit: string;
    current_qty: number;
    min_threshold: number;
    for_menu: MenuTargetType;
  }) => Promise<void>;
  onUpdateRawMaterial: (
    id: number,
    payload: Partial<Pick<RawMaterial, 'current_qty' | 'min_threshold' | 'for_menu'>>
  ) => Promise<void>;
  onDeleteRawMaterial: (id: number) => Promise<void>;
  onDeleteUnfulfilled: (id: number) => Promise<void>;
}

type ChartGranularity = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'RANGE';

const MENU_LABELS: Record<MenuTargetType, string> = {
  baput: 'Ayam Baput',
  gepuk: 'Ayam Gepuk',
  both: 'Baput & Gepuk',
};

function addDaysKey(dateKey: string, delta: number): string {
  const d = new Date(`${dateKey}T12:00:00+07:00`);
  d.setDate(d.getDate() + delta);
  return getTodayKeyWIB(d);
}

function getMondayKey(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+07:00`);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return getTodayKeyWIB(d);
}

function formatMonthShort(monthKey: string): string {
  const d = new Date(`${monthKey}-15T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return monthKey;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    month: 'short',
    year: '2-digit',
  }).format(d);
}

export const StockView: React.FC<StockViewProps> = ({
  stock,
  orders,
  unfulfilledOrders,
  onSaveStock,
  onAddRawMaterial,
  onUpdateRawMaterial,
  onDeleteRawMaterial,
  onDeleteUnfulfilled,
}) => {
  const todayKey = getTodayKeyWIB();
  const [totalProduced, setTotalProduced] = useState(stock.total_produced_today);
  const [saving, setSaving] = useState(false);

  // Add Raw Material form
  const [matName, setMatName] = useState('');
  const [matUnit, setMatUnit] = useState('gram');
  const [matQty, setMatQty] = useState(500);
  const [matMin, setMatMin] = useState(150);
  const [matMenu, setMatMenu] = useState<MenuTargetType>('baput');
  const [addingMat, setAddingMat] = useState(false);

  // Customizable Demand vs Production Chart Controls
  const [chartMode, setChartMode] = useState<ChartGranularity>('DAILY');
  const [dailySpan, setDailySpan] = useState<7 | 14 | 30>(7);
  const [rangeStart, setRangeStart] = useState(() => addDaysKey(todayKey, -6));
  const [rangeEnd, setRangeEnd] = useState(todayKey);

  useEffect(() => {
    setTotalProduced(stock.total_produced_today);
  }, [stock.total_produced_today]);

  const todayChickenStats = useMemo(() => {
    const todayOrders = orders.filter(
      (o) => o.order_status !== 'CANCELLED' && toDateKeyWIB(o.order_date) === todayKey
    );
    let baputMain = 0;
    let gepukMain = 0;
    let alaCarte = 0;

    for (const o of todayOrders) {
      if (o.menu_type === 'baput_packet') baputMain += o.main_qty;
      else gepukMain += o.main_qty;
      alaCarte += o.ala_carte_qty || 0;
    }

    const totalSold = baputMain + gepukMain + alaCarte;
    const remaining = Math.max(0, totalProduced - totalSold);
    return { totalSold, baputMain, gepukMain, alaCarte, remaining };
  }, [orders, todayKey, totalProduced]);

  // Helper to get daily metrics for any YYYY-MM-DD key
  const dailyMetricMap = useMemo(() => {
    const map = new Map<
      string,
      { produced: number; sold: number; unfulfilledQty: number }
    >();

    const ensure = (dateKey: string) => {
      let entry = map.get(dateKey);
      if (!entry) {
        entry = { produced: 0, sold: 0, unfulfilledQty: 0 };
        map.set(dateKey, entry);
      }
      return entry;
    };

    for (const p of stock.daily_productions) {
      ensure(p.date).produced = p.total_produced;
    }
    ensure(todayKey).produced = totalProduced;

    for (const o of orders) {
      if (o.order_status === 'CANCELLED') continue;
      const k = toDateKeyWIB(o.order_date);
      ensure(k).sold += o.main_qty + (o.ala_carte_qty || 0);
    }

    for (const u of unfulfilledOrders) {
      const k = toDateKeyWIB(u.created_at);
      ensure(k).unfulfilledQty += u.qty || 1;
    }

    return map;
  }, [stock.daily_productions, orders, unfulfilledOrders, todayKey, totalProduced]);

  // Flexible Demand vs Real Production Analysis (Daily / Weekly / Monthly / Custom Range)
  const demandAnalysis = useMemo(() => {
    interface BucketRow {
      key: string;
      label: string;
      produced: number;
      sold: number;
      unfulfilledQty: number;
      totalDemand: number;
    }

    let rows: BucketRow[] = [];
    let periodDesc = '';

    if (chartMode === 'DAILY') {
      periodDesc = `${dailySpan} Hari Terakhir`;
      const dates: string[] = [];
      for (let i = dailySpan - 1; i >= 0; i--) {
        dates.push(addDaysKey(todayKey, -i));
      }
      rows = dates.map((date) => {
        const m = dailyMetricMap.get(date) || { produced: 0, sold: 0, unfulfilledQty: 0 };
        return {
          key: date,
          label: formatShortDateWIB(date).replace(/\s\d{4}$/, ''),
          produced: m.produced,
          sold: m.sold,
          unfulfilledQty: m.unfulfilledQty,
          totalDemand: m.sold + m.unfulfilledQty,
        };
      });
    } else if (chartMode === 'RANGE') {
      const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
      const end = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
      periodDesc = `${formatShortDateWIB(start)} – ${formatShortDateWIB(end)}`;

      const dates: string[] = [];
      let cursor = start;
      let guard = 0;
      while (cursor <= end && guard < 45) {
        dates.push(cursor);
        cursor = addDaysKey(cursor, 1);
        guard++;
      }

      rows = dates.map((date) => {
        const m = dailyMetricMap.get(date) || { produced: 0, sold: 0, unfulfilledQty: 0 };
        return {
          key: date,
          label: formatShortDateWIB(date).replace(/\s\d{4}$/, ''),
          produced: m.produced,
          sold: m.sold,
          unfulfilledQty: m.unfulfilledQty,
          totalDemand: m.sold + m.unfulfilledQty,
        };
      });
    } else if (chartMode === 'WEEKLY') {
      periodDesc = '6 Minggu Terakhir';
      const currentMon = getMondayKey(todayKey);
      const weekStarts: string[] = [];
      for (let i = 5; i >= 0; i--) {
        weekStarts.push(addDaysKey(currentMon, -i * 7));
      }
      const weekBuckets = new Map<
        string,
        { produced: number; sold: number; unfulfilledQty: number }
      >();
      for (const ws of weekStarts) {
        weekBuckets.set(ws, { produced: 0, sold: 0, unfulfilledQty: 0 });
      }
      for (const [dateKey, val] of dailyMetricMap.entries()) {
        const mon = getMondayKey(dateKey);
        const target = weekBuckets.get(mon);
        if (target) {
          target.produced += val.produced;
          target.sold += val.sold;
          target.unfulfilledQty += val.unfulfilledQty;
        }
      }
      rows = weekStarts.map((ws) => {
        const b = weekBuckets.get(ws)!;
        const we = addDaysKey(ws, 6);
        const startLabel = ws.slice(8, 10) + '/' + ws.slice(5, 7);
        const endLabel = we.slice(8, 10) + '/' + we.slice(5, 7);
        return {
          key: ws,
          label: `${startLabel}-${endLabel}`,
          produced: b.produced,
          sold: b.sold,
          unfulfilledQty: b.unfulfilledQty,
          totalDemand: b.sold + b.unfulfilledQty,
        };
      });
    } else {
      periodDesc = '6 Bulan Terakhir';
      const [yStr, mStr] = todayKey.split('-');
      let yr = Number(yStr);
      let mo = Number(mStr);
      const months: string[] = [];
      for (let i = 0; i < 6; i++) {
        months.unshift(`${yr}-${String(mo).padStart(2, '0')}`);
        mo -= 1;
        if (mo === 0) {
          mo = 12;
          yr -= 1;
        }
      }

      const monthBuckets = new Map<
        string,
        { produced: number; sold: number; unfulfilledQty: number }
      >();
      for (const mk of months) {
        monthBuckets.set(mk, { produced: 0, sold: 0, unfulfilledQty: 0 });
      }
      for (const [dateKey, val] of dailyMetricMap.entries()) {
        const mk = dateKey.slice(0, 7);
        const target = monthBuckets.get(mk);
        if (target) {
          target.produced += val.produced;
          target.sold += val.sold;
          target.unfulfilledQty += val.unfulfilledQty;
        }
      }

      rows = months.map((mk) => {
        const b = monthBuckets.get(mk)!;
        return {
          key: mk,
          label: formatMonthShort(mk),
          produced: b.produced,
          sold: b.sold,
          unfulfilledQty: b.unfulfilledQty,
          totalDemand: b.sold + b.unfulfilledQty,
        };
      });
    }

    const maxVal = Math.max(
      10,
      ...rows.map((r) => Math.max(r.produced, r.sold, r.totalDemand))
    );

    const totalProducedSum = rows.reduce((s, r) => s + r.produced, 0);
    const totalDemandSum = rows.reduce((s, r) => s + r.totalDemand, 0);
    const totalSoldSum = rows.reduce((s, r) => s + r.sold, 0);
    const totalUnfulfilledSum = rows.reduce((s, r) => s + r.unfulfilledQty, 0);
    const fulfillmentRate =
      totalDemandSum > 0 ? Math.round((totalSoldSum / totalDemandSum) * 100) : 100;

    const peakShortage = rows
      .slice()
      .sort((a, b) => b.unfulfilledQty - a.unfulfilledQty)[0];

    return {
      rows,
      periodDesc,
      maxVal,
      totalProducedSum,
      totalDemandSum,
      totalSoldSum,
      totalUnfulfilledSum,
      fulfillmentRate,
      peakShortage,
    };
  }, [chartMode, dailySpan, rangeStart, rangeEnd, todayKey, dailyMetricMap]);

  const handleSaveProduction = async () => {
    setSaving(true);
    try {
      await onSaveStock({ total_produced_today: totalProduced, date: todayKey });
    } finally {
      setSaving(false);
    }
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matName.trim()) return;
    setAddingMat(true);
    try {
      await onAddRawMaterial({
        name: matName.trim(),
        unit: matUnit.trim() || 'gram',
        current_qty: matQty,
        min_threshold: matMin,
        for_menu: matMenu,
      });
      setMatName('');
    } finally {
      setAddingMat(false);
    }
  };

  const isFinishedToday = todayChickenStats.remaining === 0;

  return (
    <div className="space-y-6">
      {/* Unified Daily Chicken Stock */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Package className="w-5 h-5 text-ghibli-accent mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-ghibli-green">
                Kontrol Stok Ayam Harian (Baput & Gepuk)
              </h2>
              <p className="text-xs text-ghibli-lightgreen">
                Stok ayam Baput dan Gepuk menyatu (hanya berbeda sambal) dan berkurang otomatis
                setiap ada pesanan
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveProduction}
            className="px-4 py-2.5 bg-ghibli-green text-white text-xs font-semibold rounded-xl hover:bg-ghibli-dark transition-colors flex items-center gap-2 self-start sm:self-auto whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Produksi Hari Ini'}
          </button>
        </div>

        {/* 3 Metrics Row: Produksi, Terjual, Sisa */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="min-w-0 bg-ghibli-softcream/40 p-4 rounded-xl border border-ghibli-warmcream flex flex-col justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-ghibli-green block">
                Total Produksi Hari Ini
              </span>
              <span className="text-[11px] text-ghibli-lightgreen block">
                Jumlah potong ayam siap jual hari ini
              </span>
            </div>
            <div className="flex items-center gap-2 w-full min-w-0">
              <button
                type="button"
                onClick={() => setTotalProduced((v) => Math.max(0, v - 1))}
                className="w-10 h-10 shrink-0 rounded-lg border border-ghibli-warmcream bg-white flex items-center justify-center text-ghibli-green hover:bg-ghibli-softgreen"
                aria-label="Kurangi total produksi"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={0}
                value={totalProduced}
                onChange={(e) => setTotalProduced(Math.max(0, Number(e.target.value) || 0))}
                className="flex-1 min-w-0 w-full h-10 px-2 border border-ghibli-warmcream rounded-lg font-bold text-center bg-white text-ghibli-green tabular-nums font-mono text-base"
              />
              <button
                type="button"
                onClick={() => setTotalProduced((v) => v + 1)}
                className="w-10 h-10 shrink-0 rounded-lg border border-ghibli-warmcream bg-white flex items-center justify-center text-ghibli-green hover:bg-ghibli-softgreen"
                aria-label="Tambah total produksi"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="min-w-0 bg-ghibli-softcream/40 p-4 rounded-xl border border-ghibli-warmcream flex flex-col justify-between">
            <div>
              <span className="text-xs font-semibold text-ghibli-green block">
                Terjual Hari Ini (Total)
              </span>
              <span className="text-2xl font-bold text-ghibli-dark tabular-nums font-mono mt-1 block">
                {todayChickenStats.totalSold} pcs
              </span>
            </div>
            <p className="text-[11px] text-ghibli-lightgreen mt-2 tabular-nums">
              Paket Baput: {todayChickenStats.baputMain} · Paket Gepuk:{' '}
              {todayChickenStats.gepukMain} · Ayam Saja: {todayChickenStats.alaCarte}
            </p>
          </div>

          <div
            className={`min-w-0 sm:col-span-2 xl:col-span-1 p-4 rounded-xl border flex flex-col justify-between ${
              isFinishedToday
                ? 'bg-sky-50 border-sky-300'
                : 'bg-emerald-50/60 border-emerald-200'
            }`}
          >
            <div>
              <span
                className={`text-xs font-semibold block ${
                  isFinishedToday ? 'text-sky-800' : 'text-emerald-800'
                }`}
              >
                Sisa Stok Belum Terjual
              </span>
              <span
                className={`text-2xl font-bold tabular-nums font-mono mt-1 block ${
                  isFinishedToday ? 'text-sky-900' : 'text-emerald-900'
                }`}
              >
                {todayChickenStats.remaining} pcs
              </span>
            </div>

            <div className="mt-2 flex items-center gap-1.5 text-xs font-bold">
              {isFinishedToday ? (
                <span className="text-sky-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>JUALAN HARI INI SELESAI (STOK HABIS)</span>
                </span>
              ) : (
                <span className="text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>STOK TERSEDIA · SIAP TERIMA PESANAN</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Raw Materials Stock Section */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-ghibli-green">
            Kontrol Stok Bahan Baku Dapur
          </h2>
          <p className="text-xs text-ghibli-lightgreen">
            Menampilkan peringatan merah (Ga Aman / Beli) jika stok bahan baku menipis di bawah
            batas minimum
          </p>
        </div>

        <form
          onSubmit={handleAddMaterial}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
        >
          <input
            type="text"
            required
            value={matName}
            onChange={(e) => setMatName(e.target.value)}
            placeholder="Nama bahan baku baru (misal: Sambal Cabai Rawit)"
            className="sm:col-span-2 lg:col-span-4 h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
          />
          <select
            value={matMenu}
            onChange={(e) => setMatMenu(e.target.value as MenuTargetType)}
            className="lg:col-span-3 h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
          >
            <option value="baput">Untuk Menu: Ayam Baput</option>
            <option value="gepuk">Untuk Menu: Ayam Gepuk</option>
            <option value="both">Untuk Menu: Baput & Gepuk</option>
          </select>
          <input
            type="number"
            min={0}
            value={matQty}
            onChange={(e) => setMatQty(Math.max(0, Number(e.target.value) || 0))}
            placeholder="Stok"
            className="lg:col-span-1 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream tabular-nums"
          />
          <input
            type="text"
            value={matUnit}
            onChange={(e) => setMatUnit(e.target.value)}
            placeholder="Satuan"
            className="lg:col-span-1 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
          />
          <input
            type="number"
            min={0}
            value={matMin}
            onChange={(e) => setMatMin(Math.max(0, Number(e.target.value) || 0))}
            placeholder="Min"
            title="Batas minimum aman"
            className="lg:col-span-1 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream tabular-nums"
          />
          <button
            type="submit"
            disabled={addingMat}
            className="sm:col-span-2 lg:col-span-2 h-10 px-3 bg-ghibli-green text-white text-xs font-semibold rounded-xl hover:bg-ghibli-dark transition-colors flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Tambah Bahan
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-ghibli-dark">
            <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream">
              <tr>
                <th className="py-3 px-3">Nama Bahan Baku</th>
                <th className="py-3 px-3">Untuk Menu</th>
                <th className="py-3 px-3">Stok Saat Ini</th>
                <th className="py-3 px-3 text-right">Batas Minimum</th>
                <th className="py-3 px-3 text-center">Status Bahan</th>
                <th className="py-3 px-3 text-center w-16">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ghibli-softcream">
              {stock.raw_materials.map((item) => {
                const isLow = item.current_qty <= item.min_threshold;
                return (
                  <tr key={item.id} className="hover:bg-ghibli-cream/50">
                    <td className="py-3 px-3 font-bold text-ghibli-dark">{item.name}</td>
                    <td className="py-3 px-3">
                      <select
                        value={item.for_menu}
                        onChange={(e) =>
                          onUpdateRawMaterial(item.id, {
                            for_menu: e.target.value as MenuTargetType,
                          })
                        }
                        className="h-8 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream text-xs"
                      >
                        <option value="baput">{MENU_LABELS.baput}</option>
                        <option value="gepuk">{MENU_LABELS.gepuk}</option>
                        <option value="both">{MENU_LABELS.both}</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRawMaterial(item.id, {
                              current_qty: Math.max(0, item.current_qty - 50),
                            })
                          }
                          className="w-7 h-7 rounded border border-ghibli-warmcream bg-white flex items-center justify-center text-ghibli-green hover:bg-ghibli-softgreen"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={item.current_qty}
                          onChange={(e) =>
                            onUpdateRawMaterial(item.id, {
                              current_qty: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-20 h-7 px-2 border border-ghibli-warmcream rounded text-center font-mono tabular-nums bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRawMaterial(item.id, {
                              current_qty: item.current_qty + 50,
                            })
                          }
                          className="w-7 h-7 rounded border border-ghibli-warmcream bg-white flex items-center justify-center text-ghibli-green hover:bg-ghibli-softgreen"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <span className="text-ghibli-lightgreen ml-1">{item.unit}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-ghibli-lightgreen">
                      {item.min_threshold} {item.unit}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {isLow ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          GA AMAN / BELI!
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          AMAN
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onDeleteRawMaterial(item.id)}
                        className="p-1 text-ghibli-lightgreen hover:text-red-700"
                        aria-label={`Hapus bahan ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Demand vs Real Production Chart & Analysis (Customizable Period) */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <BarChart3 className="w-5 h-5 text-ghibli-accent mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base font-bold text-ghibli-green">
                Analisis & Grafik Permintaan vs Produksi Real ({demandAnalysis.periodDesc})
              </h3>
              <p className="text-xs text-ghibli-lightgreen">
                Pilih tampilan harian, mingguan, bulanan, atau rentang tanggal sesuai kebutuhan
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-ghibli-softcream/70 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'DAILY', label: 'Harian' },
                  { id: 'WEEKLY', label: 'Mingguan' },
                  { id: 'MONTHLY', label: 'Bulanan' },
                  { id: 'RANGE', label: 'Rentang Waktu' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMode(m.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    chartMode === m.id
                      ? 'bg-ghibli-green text-white'
                      : 'text-ghibli-green hover:bg-white/70'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {chartMode === 'DAILY' && (
              <select
                value={dailySpan}
                onChange={(e) => setDailySpan(Number(e.target.value) as 7 | 14 | 30)}
                aria-label="Rentang hari"
                className="h-9 px-2.5 border border-ghibli-warmcream rounded-lg bg-ghibli-cream text-xs font-semibold text-ghibli-green"
              >
                <option value={7}>7 Hari Terakhir</option>
                <option value={14}>14 Hari Terakhir</option>
                <option value={30}>30 Hari Terakhir</option>
              </select>
            )}

            {chartMode === 'RANGE' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="h-9 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
                />
                <span className="text-ghibli-lightgreen">s/d</span>
                <input
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="h-9 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
                />
              </div>
            )}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-[#4A6B53] inline-block" />
            Produksi Real
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-[#6B8E72] inline-block" />
            Terjual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-[#D9825B] inline-block" />
            Gagal (Stok Habis / Belum Produksi)
          </span>
        </div>

        {/* Summary Insights */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-ghibli-cream p-3.5 rounded-xl border border-ghibli-warmcream">
            <span className="text-ghibli-lightgreen block">
              Total Permintaan ({demandAnalysis.periodDesc})
            </span>
            <span className="text-lg font-bold text-ghibli-dark font-mono tabular-nums">
              {demandAnalysis.totalDemandSum} pcs
            </span>
          </div>
          <div className="bg-ghibli-cream p-3.5 rounded-xl border border-ghibli-warmcream">
            <span className="text-ghibli-lightgreen block">Total Produksi Real</span>
            <span className="text-lg font-bold text-ghibli-green font-mono tabular-nums">
              {demandAnalysis.totalProducedSum} pcs
            </span>
          </div>
          <div className="bg-ghibli-cream p-3.5 rounded-xl border border-ghibli-warmcream">
            <span className="text-ghibli-lightgreen block">Terpenuhi / Gagal</span>
            <span className="text-lg font-bold text-ghibli-accent font-mono tabular-nums">
              {demandAnalysis.fulfillmentRate}% · {demandAnalysis.totalUnfulfilledSum} gagal
            </span>
          </div>
          <div className="bg-ghibli-cream p-3.5 rounded-xl border border-ghibli-warmcream">
            <span className="text-ghibli-lightgreen block">Rekomendasi Produksi</span>
            <span className="text-sm font-bold text-ghibli-dark block mt-0.5">
              {demandAnalysis.totalUnfulfilledSum > 0
                ? `Tambah +${Math.max(1, Math.ceil(demandAnalysis.totalUnfulfilledSum / Math.max(1, demandAnalysis.rows.length)))}–${demandAnalysis.peakShortage?.unfulfilledQty || 2} porsi`
                : 'Produksi sudah seimbang'}
            </span>
          </div>
        </div>

        {/* Clean Responsive SVG Grouped Bar Chart */}
        <div className="w-full overflow-x-auto">
          <div style={{ minWidth: `${Math.max(540, demandAnalysis.rows.length * 64)}px` }}>
            <svg viewBox="0 0 740 225" className="w-full h-56 overflow-visible">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 180 - ratio * 150;
                const val = Math.round(ratio * demandAnalysis.maxVal);
                return (
                  <g key={ratio}>
                    <line
                      x1="40"
                      y1={y}
                      x2="725"
                      y2={y}
                      stroke="#F4EBD9"
                      strokeWidth="1"
                    />
                    <text
                      x="32"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#6B8E72] text-[10px] font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {demandAnalysis.rows.map((row, idx) => {
                const slotWidth = 670 / Math.max(1, demandAnalysis.rows.length);
                const centerX = 50 + idx * slotWidth + slotWidth / 2;
                const barW = Math.max(5, Math.min(20, slotWidth / 4.2));

                const hProd = (row.produced / demandAnalysis.maxVal) * 150;
                const hSold = (row.sold / demandAnalysis.maxVal) * 150;
                const hFail = (row.unfulfilledQty / demandAnalysis.maxVal) * 150;
                const showValueLabels = demandAnalysis.rows.length <= 16;

                return (
                  <g key={row.key}>
                    <rect
                      x={centerX - barW * 1.6}
                      y={180 - hProd}
                      width={barW}
                      height={Math.max(2, hProd)}
                      rx="3"
                      fill="#4A6B53"
                    >
                      <title>{`Produksi Real (${row.label}): ${row.produced} pcs`}</title>
                    </rect>
                    {showValueLabels && row.produced > 0 && (
                      <text
                        x={centerX - barW * 1.1}
                        y={175 - hProd}
                        textAnchor="middle"
                        className="fill-[#4A6B53] text-[9px] font-mono font-bold"
                      >
                        {row.produced}
                      </text>
                    )}

                    <rect
                      x={centerX - barW * 0.45}
                      y={180 - hSold}
                      width={barW}
                      height={Math.max(2, hSold)}
                      rx="3"
                      fill="#6B8E72"
                    >
                      <title>{`Terjual (${row.label}): ${row.sold} pcs`}</title>
                    </rect>
                    {showValueLabels && row.sold > 0 && (
                      <text
                        x={centerX + barW * 0.05}
                        y={175 - hSold}
                        textAnchor="middle"
                        className="fill-[#6B8E72] text-[9px] font-mono font-bold"
                      >
                        {row.sold}
                      </text>
                    )}

                    <rect
                      x={centerX + barW * 0.7}
                      y={180 - hFail}
                      width={barW}
                      height={Math.max(2, hFail)}
                      rx="3"
                      fill="#D9825B"
                    >
                      <title>{`Permintaan Gagal (${row.label}): ${row.unfulfilledQty} pcs`}</title>
                    </rect>
                    {row.unfulfilledQty > 0 && (
                      <text
                        x={centerX + barW * 1.2}
                        y={175 - hFail}
                        textAnchor="middle"
                        className="fill-[#D9825B] text-[9px] font-mono font-bold"
                      >
                        {row.unfulfilledQty}
                      </text>
                    )}

                    <text
                      x={centerX}
                      y={202}
                      textAnchor="middle"
                      className="fill-[#2C3A2E] text-[9px] font-semibold"
                    >
                      {demandAnalysis.rows.length > 18 && idx % 2 === 1 ? '' : row.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Unfulfilled Orders Table */}
        <div className="pt-2 border-t border-ghibli-softcream">
          <h4 className="text-sm font-bold text-ghibli-green mb-2.5">
            Riwayat Permintaan Gagal (Stok Habis / Belum Produksi)
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-ghibli-dark">
              <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream">
                <tr>
                  <th className="py-2.5 px-3">Tanggal & Jam</th>
                  <th className="py-2.5 px-3">Pemesan</th>
                  <th className="py-2.5 px-3">Menu Diminta</th>
                  <th className="py-2.5 px-3 text-center">Qty</th>
                  <th className="py-2.5 px-3">Alasan</th>
                  <th className="py-2.5 px-3 text-right">Potensi Omset</th>
                  <th className="py-2.5 px-3 text-center w-14">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ghibli-softcream">
                {unfulfilledOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-ghibli-lightgreen">
                      Belum ada catatan pesanan gagal karena kehabisan stok.
                    </td>
                  </tr>
                ) : (
                  unfulfilledOrders.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {formatShortDateWIB(item.created_at)} · {formatTimeWIB(item.created_at)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold">{item.customer}</td>
                      <td className="py-2.5 px-3">{item.item}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold">
                        {item.qty}
                      </td>
                      <td className="py-2.5 px-3">
                        {item.reason === 'STOK_HABIS' ? 'Kehabisan Stok Bahan' : 'Belum Diproduksi'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-amber-800 font-mono tabular-nums">
                        {formatIDR(item.lost_revenue)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteUnfulfilled(item.id)}
                          className="p-1 text-ghibli-lightgreen hover:text-red-700"
                          aria-label={`Hapus catatan gagal ${item.customer}`}
                          title="Hapus catatan ini"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
