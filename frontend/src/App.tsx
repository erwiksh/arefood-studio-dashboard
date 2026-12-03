import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Clock,
  MapPin,
  PiggyBank,
  ScrollText,
  Store,
  X,
} from 'lucide-react';
import { FinanceView } from './components/FinanceView';
import { GisRouteView } from './components/GisRouteView';
import { PosView, type OrderEditPayload } from './components/PosView';
import { SopScheduleView } from './components/SopScheduleView';
import { StockView } from './components/StockView';
import type {
  AlaCarteType,
  CourierStatus,
  DashboardSnapshot,
  DeliveryStatus,
  MainMenuType,
  MarketingScheduleItem,
  MenuTargetType,
  OperationalStage,
  PaymentMethod,
  PaymentStatus,
  RawMaterial,
  SopItem,
} from './types';
import { formatIDR, getTodayKeyWIB, toDateKeyWIB } from './utils/format';

type TabKey = 'pos' | 'geo' | 'stock' | 'finance' | 'marketing';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Terjadi kesalahan antarmuka.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FDFBF7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-6 space-y-3 text-center">
            <h1 className="text-base font-bold text-red-700">
              Terjadi Gangguan Tampilan Are Food Studio
            </h1>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[#4A5D4E] text-white text-xs font-semibold rounded-xl"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('pos');
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('id-ID')
  );
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      const rawText = await res.text();
      let data: DashboardSnapshot | { error?: string } | null = null;
      try {
        data = rawText ? (JSON.parse(rawText) as DashboardSnapshot) : null;
      } catch {
        data = null;
      }
      if (!res.ok || !data || !('orders' in data)) {
        const serverErr =
          data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
            ? data.error
            : 'Gagal memuat data server Are Food.';
        throw new Error(serverErr);
      }
      setSnapshot(data);
      setErrorMsg(null);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const isNetworkErr =
        err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(rawMsg);
      setErrorMsg(
        isNetworkErr
          ? 'Server Node.js belum terhubung (Failed to fetch). Pastikan Jalankan-AreFood.bat / npm run dev masih terbuka & berjalan di http://localhost:3000.'
          : rawMsg || 'Terjadi kesalahan koneksi.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const [todayKey, setTodayKey] = useState(() => getTodayKeyWIB());

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(new Date().toLocaleTimeString('id-ID'));
      const currentKey = getTodayKeyWIB();
      if (currentKey !== todayKey) {
        setTodayKey(currentKey);
        fetchDashboard();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [todayKey, fetchDashboard]);

  const apiMutate = useCallback(
    async (
      url: string,
      method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
      body?: unknown,
      successMessage?: string
    ) => {
      try {
        const res = await fetch(url, {
          method,
          headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const rawText = await res.text();
        let data: { error?: string; snapshot?: DashboardSnapshot } | DashboardSnapshot | null = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }
        if (!res.ok) {
          const errText =
            data && typeof data === 'object' && 'error' in data && data.error
              ? data.error
              : `Permintaan gagal diproses (HTTP ${res.status}).`;
          throw new Error(errText);
        }
        if (!data || typeof data !== 'object') {
          throw new Error('Respons server tidak valid. Pastikan server berjalan lewat http://localhost:3000.');
        }
        const nextSnapshot: DashboardSnapshot =
          'snapshot' in data && data.snapshot ? data.snapshot : (data as DashboardSnapshot);
        setSnapshot(nextSnapshot);
        if (successMessage) showToast(successMessage, 'success');
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : '';
        const isNetworkErr =
          err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(rawMsg);
        showToast(
          isNetworkErr
            ? 'Koneksi ke server terputus (Failed to fetch). Pastikan jendela Jalankan-AreFood.bat / npm run dev masih menyala & akses lewat http://localhost:3000.'
            : rawMsg || 'Terjadi kesalahan saat menyimpan data.',
          'error'
        );
      }
    },
    [showToast]
  );

  const handleCreateOrder = useCallback(
    async (payload: Omit<OrderEditPayload, 'order_status'>) => {
      await apiMutate(
        '/api/orders',
        'POST',
        payload,
        'Pesanan disimpan, stok berkurang otomatis, & rute GIS diperbarui.'
      );
    },
    [apiMutate]
  );

  const handleUpdateOrder = useCallback(
    async (orderId: number, payload: OrderEditPayload) => {
      await apiMutate(
        `/api/orders/${orderId}`,
        'PATCH',
        payload,
        'Perubahan pesanan, metode pembayaran, & rute pengantaran berhasil disimpan.'
      );
    },
    [apiMutate]
  );

  // Handler Hapus Pesanan
  const handleDeleteOrder = useCallback(
    async (orderId: number) => {
      await apiMutate(
        `/api/orders/${orderId}`,
        'DELETE',
        undefined,
        'Pesanan berhasil dihapus dari sistem.'
      );
    },
    [apiMutate]
  );

  const handleAddLocation = useCallback(
    async (payload: { name: string; lat: number; lng: number }) => {
      await apiMutate(
        '/api/locations',
        'POST',
        payload,
        `Titik kos ${payload.name} berhasil ditambahkan ke peta GIS.`
      );
    },
    [apiMutate]
  );

  const handleTogglePayment = useCallback(
    async (orderId: number) => {
      await apiMutate(
        `/api/orders/${orderId}/payment`,
        'PATCH',
        {},
        'Status pembayaran pesanan diperbarui.'
      );
    },
    [apiMutate]
  );

  const handleUpdateRouteStatus = useCallback(
    async (routeId: number, deliveryStatus: DeliveryStatus) => {
      const label =
        deliveryStatus === 'DELIVERED'
          ? 'Pengantaran ditandai selesai & rute diurutkan ulang.'
          : 'Kurir sedang dalam perjalanan menuju tujuan.';
      await apiMutate(
        `/api/routes/${routeId}/status`,
        'PATCH',
        { delivery_status: deliveryStatus },
        label
      );
    },
    [apiMutate]
  );

  const handleReassignCourier = useCallback(
    async (routeId: number, courierId: number) => {
      await apiMutate(
        `/api/routes/${routeId}/courier`,
        'PATCH',
        { courier_id: courierId },
        'Kurir pengantar diperbarui.'
      );
    },
    [apiMutate]
  );

  const handleAddCourier = useCallback(
    async (payload: {
      courier_name: string;
      phone_number: string;
      vehicle_number: string;
    }) => {
      await apiMutate('/api/couriers', 'POST', payload, 'Kurir baru ditambahkan.');
    },
    [apiMutate]
  );

  const handleUpdateCourierStatus = useCallback(
    async (courierId: number, status: CourierStatus) => {
      await apiMutate(`/api/couriers/${courierId}`, 'PATCH', { status }, 'Status kurir diperbarui.');
    },
    [apiMutate]
  );

  const handleDeleteCourier = useCallback(
    async (courierId: number) => {
      await apiMutate(`/api/couriers/${courierId}`, 'DELETE', undefined, 'Kurir dihapus dari sistem.');
    },
    [apiMutate]
  );

  const handleSaveStock = useCallback(
    async (payload: { total_produced_today: number; date?: string }) => {
      await apiMutate('/api/stock', 'PUT', payload, 'Total produksi hari ini diperbarui.');
    },
    [apiMutate]
  );

  const handleAddRawMaterial = useCallback(
    async (payload: {
      name: string;
      unit: string;
      current_qty: number;
      min_threshold: number;
      for_menu: MenuTargetType;
    }) => {
      await apiMutate('/api/raw-materials', 'POST', payload, 'Bahan baku baru ditambahkan.');
    },
    [apiMutate]
  );

  const handleUpdateRawMaterial = useCallback(
    async (
      id: number,
      payload: Partial<Pick<RawMaterial, 'current_qty' | 'min_threshold' | 'for_menu'>>
    ) => {
      await apiMutate(`/api/raw-materials/${id}`, 'PATCH', payload);
    },
    [apiMutate]
  );

  const handleDeleteRawMaterial = useCallback(
    async (id: number) => {
      await apiMutate(`/api/raw-materials/${id}`, 'DELETE', undefined, 'Bahan baku dihapus.');
    },
    [apiMutate]
  );

  const handleAddExpense = useCallback(
    async (payload: { description: string; amount: number; pay_method: PaymentMethod }) => {
      await apiMutate('/api/expenses', 'POST', payload, 'Pengeluaran harian dicatat.');
    },
    [apiMutate]
  );

  const handleDeleteExpense = useCallback(
    async (expenseId: number) => {
      await apiMutate(`/api/expenses/${expenseId}`, 'DELETE', undefined, 'Pengeluaran dihapus.');
    },
    [apiMutate]
  );

  const handleSaveReconciliation = useCallback(
    async (payload: {
      date: string;
      real_qris: number | null;
      real_cash: number | null;
      notes: string;
    }) => {
      await apiMutate(
        '/api/reconciliation',
        'PUT',
        payload,
        'Data rekonsiliasi uang real disimpan.'
      );
    },
    [apiMutate]
  );

  const handleLogUnfulfilled = useCallback(
    async (payload: {
      customer: string;
      item: string;
      qty: number;
      reason: 'STOK_HABIS' | 'BELUM_PRODUKSI';
      lost_revenue: number;
    }) => {
      await apiMutate(
        '/api/unfulfilled',
        'POST',
        payload,
        'Catatan pesanan stok habis berhasil disimpan.'
      );
    },
    [apiMutate]
  );

  const handleDeleteUnfulfilled = useCallback(
    async (id: number) => {
      await apiMutate(
        `/api/unfulfilled/${id}`,
        'DELETE',
        undefined,
        'Catatan permintaan gagal dihapus.'
      );
    },
    [apiMutate]
  );

  const handleAddMarketing = useCallback(
    async (payload: { scheduled_date: string; activity: string; video_url: string }) => {
      await apiMutate('/api/marketing', 'POST', payload, 'Jadwal promosi ditambahkan.');
    },
    [apiMutate]
  );

  const handleUpdateMarketing = useCallback(
    async (
      id: number,
      payload: Partial<
        Pick<MarketingScheduleItem, 'scheduled_date' | 'activity' | 'video_url' | 'completed'>
      >
    ) => {
      await apiMutate(
        `/api/marketing/${id}`,
        'PATCH',
        payload,
        payload.completed
          ? 'Jadwal promosi selesai & dipindahkan ke History.'
          : 'Jadwal promosi diperbarui.'
      );
    },
    [apiMutate]
  );

  const handleDeleteMarketing = useCallback(
    async (id: number) => {
      await apiMutate(`/api/marketing/${id}`, 'DELETE', undefined, 'Jadwal promosi dihapus.');
    },
    [apiMutate]
  );

  const handleAddSop = useCallback(
    async (payload: { instruction: string; start_time: string; end_time: string }) => {
      await apiMutate('/api/sop', 'POST', payload, 'Instruksi SOP ditambahkan.');
    },
    [apiMutate]
  );

  const handleUpdateSop = useCallback(
    async (
      id: number,
      payload: Partial<Pick<SopItem, 'instruction' | 'start_time' | 'end_time' | 'done_today'>>
    ) => {
      await apiMutate(`/api/sop/${id}`, 'PATCH', payload, 'SOP operasional diperbarui.');
    },
    [apiMutate]
  );

  const handleDeleteSop = useCallback(
    async (id: number) => {
      await apiMutate(`/api/sop/${id}`, 'DELETE', undefined, 'Instruksi SOP dihapus.');
    },
    [apiMutate]
  );

  const handleStampOperational = useCallback(
    async (stage: OperationalStage) => {
      await apiMutate(
        '/api/operational/stamp',
        'POST',
        { stage },
        'Jam operasional berhasil direkam.'
      );
    },
    [apiMutate]
  );

  const handleResetOperational = useCallback(async () => {
    await apiMutate(
      '/api/operational/reset',
      'POST',
      {},
      'Rekaman jam operasional hari ini direset.'
    );
  }, [apiMutate]);

  const handleResetClean = useCallback(async () => {
    await apiMutate(
      '/api/reset-clean',
      'POST',
      {},
      'Semua data transaksi dibersihkan. Siap dipakai dari awal!'
    );
  }, [apiMutate]);

  const revenueSummary = useMemo(() => {
    if (!snapshot) return { total: 0, paid: 0, unpaid: 0 };
    const valid = snapshot.orders.filter(
      (o) => o.order_status !== 'CANCELLED' && toDateKeyWIB(o.order_date) === todayKey
    );
    const total = valid.reduce((s, o) => s + o.total_price, 0);
    const paid = valid
      .filter((o) => o.pay_status === 'PAID')
      .reduce((s, o) => s + o.total_price, 0);
    const unpaid = valid
      .filter((o) => o.pay_status === 'UNPAID')
      .reduce((s, o) => s + o.total_price, 0);
    return { total, paid, unpaid };
  }, [snapshot, todayKey]);

  const stockNavMeta = useMemo(() => {
    if (!snapshot) return { text: 'Aman', tone: 'ok' as const };
    const soldToday = snapshot.orders
      .filter((o) => o.order_status !== 'CANCELLED' && toDateKeyWIB(o.order_date) === todayKey)
      .reduce((s, o) => s + o.main_qty + (o.ala_carte_qty || 0), 0);
    const remainingChicken = Math.max(0, snapshot.stock.total_produced_today - soldToday);
    const hasLowMaterial = snapshot.stock.raw_materials.some(
      (m) => m.current_qty <= m.min_threshold
    );

    if (remainingChicken === 0) {
      return { text: 'Selesai', tone: 'blue' as const };
    }
    if (hasLowMaterial) {
      return { text: 'Bahan Tipis', tone: 'danger' as const };
    }
    return { text: `${remainingChicken} pcs`, tone: 'ok' as const };
  }, [snapshot, todayKey]);

  const activeRouteCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.delivery_routes.filter((r) => r.delivery_status !== 'DELIVERED').length;
  }, [snapshot]);

  const navItems: Array<{
    key: TabKey;
    label: string;
    icon: React.ReactNode;
    meta?: string;
    metaTone?: 'danger' | 'ok' | 'blue' | 'neutral';
  }> = [
    {
      key: 'pos',
      label: 'Kasir Pesanan (POS)',
      icon: <Store className="w-4 h-4 shrink-0" />,
    },
    {
      key: 'geo',
      label: 'Rute Antar (GIS)',
      icon: <MapPin className="w-4 h-4 shrink-0" />,
      meta: activeRouteCount > 0 ? `${activeRouteCount} aktif` : undefined,
      metaTone: 'neutral',
    },
    {
      key: 'stock',
      label: 'Manajemen Stok Harian',
      icon: <Boxes className="w-4 h-4 shrink-0 text-ghibli-accent" />,
      meta: stockNavMeta.text,
      metaTone: stockNavMeta.tone,
    },
    {
      key: 'finance',
      label: 'Keuangan & Kasbon',
      icon: <PiggyBank className="w-4 h-4 shrink-0" />,
    },
    {
      key: 'marketing',
      label: 'SOP & Schedule',
      icon: <ScrollText className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="min-h-screen bg-ghibli-cream text-ghibli-dark flex flex-col">
      {/* Top Bar */}
      <header className="bg-ghibli-green text-ghibli-cream sticky top-0 z-40 border-b border-ghibli-lightgreen/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('pos');
            }}
            className="text-base sm:text-lg font-bold tracking-wide text-ghibli-cream whitespace-nowrap shrink-0 font-display"
          >
            ARE FOOD STUDIO
          </a>

          <div className="hidden md:flex items-center gap-3 text-xs text-ghibli-softgreen whitespace-nowrap">
            <span>Kitchen Base: Balun Ijuk</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-ghibli-cream">
              <Clock className="w-3.5 h-3.5 text-ghibli-warmcream" />
              {clockText} WIB
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'geo' ? 'pos' : 'geo')}
            className="px-3.5 py-1.5 bg-ghibli-softcream text-ghibli-dark font-semibold text-xs rounded-lg hover:bg-ghibli-warmcream transition-colors whitespace-nowrap shrink-0"
          >
            {activeTab === 'geo' ? 'Ke Kasir POS' : `Lihat Peta Rute (${activeRouteCount})`}
          </button>
        </div>
      </header>

      {/* Mobile Tab Bar */}
      <nav
        aria-label="Navigasi Utama Mobile"
        className="lg:hidden bg-white border-b border-ghibli-warmcream px-3 py-2 overflow-x-auto"
      >
        <div className="flex items-center gap-1.5 min-w-max">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-ghibli-green text-white'
                    : 'text-ghibli-green hover:bg-ghibli-softgreen'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Compact Revenue Strip */}
      <div className="lg:hidden bg-ghibli-green text-ghibli-cream px-4 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-ghibli-softgreen mr-1.5">Omset Hari Ini:</span>
            <span className="font-bold font-mono tabular-nums">
              {formatIDR(revenueSummary.total)}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono tabular-nums">
            <span>Masuk: {formatIDR(revenueSummary.paid)}</span>
            <span className="text-amber-200">Kasbon: {formatIDR(revenueSummary.unpaid)}</span>
          </div>
        </div>
      </div>

      {/* Main Layout */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 flex-grow w-full grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4">
          <nav
            aria-label="Navigasi Dashboard"
            className="bg-white border border-ghibli-warmcream rounded-2xl p-3 space-y-1"
          >
            {navItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`w-full text-left px-3.5 py-3 rounded-xl flex items-center justify-between gap-2 font-semibold text-sm transition-colors ${
                    active
                      ? 'bg-ghibli-green text-ghibli-cream'
                      : 'text-ghibli-green hover:bg-ghibli-softgreen'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.meta && (
                    <span
                      className={`text-xs font-bold shrink-0 tabular-nums ${
                        active
                          ? 'text-ghibli-warmcream'
                          : item.metaTone === 'blue'
                            ? 'text-sky-700'
                            : item.metaTone === 'danger'
                              ? 'text-red-700'
                              : item.metaTone === 'ok'
                                ? 'text-emerald-700'
                                : 'text-ghibli-lightgreen'
                      }`}
                    >
                      {item.meta}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Daily Revenue Summary */}
          <div className="bg-ghibli-green text-ghibli-cream rounded-2xl p-5 space-y-3 border border-ghibli-lightgreen">
            <h2 className="text-xs font-bold text-ghibli-softcream uppercase tracking-wider">
              Ringkasan Omset Hari Ini
            </h2>
            <div>
              <p className="text-xs text-ghibli-softgreen">Total Omset Pesanan</p>
              <p className="text-2xl font-bold text-ghibli-cream tabular-nums font-mono mt-0.5">
                {formatIDR(revenueSummary.total)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-ghibli-lightgreen/50">
              <div>
                <span className="text-ghibli-softcream block">Uang Masuk</span>
                <span className="font-bold text-ghibli-cream tabular-nums font-mono">
                  {formatIDR(revenueSummary.paid)}
                </span>
              </div>
              <div>
                <span className="text-ghibli-softcream block">Belum Bayar</span>
                <span className="font-bold text-amber-200 tabular-nums font-mono">
                  {formatIDR(revenueSummary.unpaid)}
                </span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="lg:col-span-9 min-w-0">
          {loading ? (
            <div className="bg-white border border-ghibli-warmcream rounded-2xl p-8 space-y-4 animate-pulse">
              <div className="h-6 bg-ghibli-softcream rounded w-1/3" />
              <div className="h-32 bg-ghibli-softcream/60 rounded-xl" />
              <div className="h-48 bg-ghibli-softcream/60 rounded-xl" />
            </div>
          ) : errorMsg || !snapshot ? (
            <div className="bg-white border border-red-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-base font-bold text-red-700">Gagal Memuat Data Server</h2>
              <p className="text-xs text-ghibli-dark">{errorMsg || 'Koneksi terputus.'}</p>
              <button
                type="button"
                onClick={fetchDashboard}
                className="px-4 py-2 bg-ghibli-green text-white text-xs font-semibold rounded-xl"
              >
                Coba Lagi
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'pos' && (
                <PosView
                  locations={snapshot.locations}
                  customers={snapshot.customers}
                  couriers={snapshot.couriers}
                  orders={snapshot.orders}
                  routes={snapshot.delivery_routes}
                  onCreateOrder={handleCreateOrder}
                  onUpdateOrder={handleUpdateOrder}
                  onDeleteOrder={handleDeleteOrder}
                  onAddLocation={handleAddLocation}
                  onTogglePayment={handleTogglePayment}
                  onMarkDelivered={(routeId) => handleUpdateRouteStatus(routeId, 'DELIVERED')}
                  onLogUnfulfilled={handleLogUnfulfilled}
                />
              )}

              {activeTab === 'geo' && (
                <GisRouteView
                  kitchen={snapshot.kitchen}
                  routes={snapshot.delivery_routes}
                  couriers={snapshot.couriers}
                  onUpdateRouteStatus={handleUpdateRouteStatus}
                  onReassignCourier={handleReassignCourier}
                  onAddCourier={handleAddCourier}
                  onUpdateCourierStatus={handleUpdateCourierStatus}
                  onDeleteCourier={handleDeleteCourier}
                />
              )}

              {activeTab === 'stock' && (
                <StockView
                  stock={snapshot.stock}
                  orders={snapshot.orders}
                  unfulfilledOrders={snapshot.unfulfilled_orders}
                  onSaveStock={handleSaveStock}
                  onAddRawMaterial={handleAddRawMaterial}
                  onUpdateRawMaterial={handleUpdateRawMaterial}
                  onDeleteRawMaterial={handleDeleteRawMaterial}
                  onDeleteUnfulfilled={handleDeleteUnfulfilled}
                />
              )}

              {activeTab === 'finance' && (
                <FinanceView
                  orders={snapshot.orders}
                  expenses={snapshot.expenses}
                  reconciliations={snapshot.reconciliations}
                  unfulfilledOrders={snapshot.unfulfilled_orders}
                  onAddExpense={handleAddExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onTogglePayment={handleTogglePayment}
                  onSaveReconciliation={handleSaveReconciliation}
                />
              )}

              {activeTab === 'marketing' && (
                <SopScheduleView
                  marketingSchedule={snapshot.marketing_schedule}
                  sopList={snapshot.sop_list}
                  operationalLogs={snapshot.operational_logs}
                  storageMode={snapshot.storage_mode}
                  counts={{
                    customers: snapshot.customers.length,
                    couriers: snapshot.couriers.length,
                    orders: snapshot.orders.length,
                    routes: snapshot.delivery_routes.length,
                  }}
                  onStampOperational={handleStampOperational}
                  onResetOperational={handleResetOperational}
                  onAddMarketing={handleAddMarketing}
                  onUpdateMarketing={handleUpdateMarketing}
                  onDeleteMarketing={handleDeleteMarketing}
                  onAddSop={handleAddSop}
                  onUpdateSop={handleUpdateSop}
                  onDeleteSop={handleDeleteSop}
                  onResetClean={handleResetClean}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Footer */}
      <footer className="border-t border-ghibli-warmcream bg-white/70 py-4 mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ghibli-lightgreen">
          <span>Are Food Studio · Warm Home-Cooked Goodness · Balun Ijuk</span>
          <span>Basis Data Geospasial & Optimasi Rute Pengantaran</span>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 max-w-sm px-4 py-3 rounded-xl border shadow-lg flex items-center gap-2.5 text-xs font-semibold ${
            toast.tone === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-ghibli-green text-ghibli-cream border-ghibli-lightgreen'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-75 hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}