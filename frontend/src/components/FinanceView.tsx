import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  PiggyBank,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  CashReconciliation,
  Expense,
  Order,
  PaymentMethod,
  UnfulfilledOrder,
} from '../types';
import {
  formatDayDateWIB,
  formatIDR,
  formatShortDateWIB,
  formatTimeWIB,
  getTodayKeyWIB,
  toDateKeyWIB,
} from '../utils/format';

interface FinanceViewProps {
  orders: Order[];
  expenses: Expense[];
  reconciliations: CashReconciliation[];
  unfulfilledOrders: UnfulfilledOrder[];
  onAddExpense: (payload: {
    description: string;
    amount: number;
    pay_method: PaymentMethod;
  }) => Promise<void>;
  onDeleteExpense: (expenseId: number) => Promise<void>;
  onTogglePayment: (orderId: number) => Promise<void>;
  onSaveReconciliation: (payload: {
    date: string;
    real_qris: number | null;
    real_cash: number | null;
    notes: string;
  }) => Promise<void>;
}

type ChartPeriodMode = 'ALL' | 'DAY' | 'MONTH' | 'RANGE';

export const FinanceView: React.FC<FinanceViewProps> = ({
  orders,
  expenses,
  reconciliations,
  unfulfilledOrders,
  onAddExpense,
  onDeleteExpense,
  onTogglePayment,
  onSaveReconciliation,
}) => {
  const todayKey = getTodayKeyWIB();
  const monthKey = todayKey.slice(0, 7);
  const monthStartKey = `${monthKey}-01`;

  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [expPayMethod, setExpPayMethod] = useState<PaymentMethod>('CASH');
  const [savingExp, setSavingExp] = useState(false);

  // Payment Method Chart Period Filter (Semua / Per Hari / Per Bulan / Rentang Tanggal)
  const [chartMode, setChartMode] = useState<ChartPeriodMode>('ALL');
  const [chartDay, setChartDay] = useState(todayKey);
  const [chartMonth, setChartMonth] = useState(monthKey);
  const [chartRangeStart, setChartRangeStart] = useState(monthStartKey);
  const [chartRangeEnd, setChartRangeEnd] = useState(todayKey);

  // Recap date range (default: current month 1st -> today)
  const [startDate, setStartDate] = useState(monthStartKey);
  const [endDate, setEndDate] = useState(todayKey);

  // Local draft inputs for real_qris and real_cash per date
  const [draftRecons, setDraftRecons] = useState<
    Record<string, { realQris: string; realCash: string }>
  >({});

  const summary = useMemo(() => {
    const validOrders = orders.filter((o) => o.order_status !== 'CANCELLED');
    const totalRevenue = validOrders.reduce((s, o) => s + o.total_price, 0);
    const paidRevenue = validOrders
      .filter((o) => o.pay_status === 'PAID')
      .reduce((s, o) => s + o.total_price, 0);
    const unpaidRevenue = validOrders
      .filter((o) => o.pay_status === 'UNPAID')
      .reduce((s, o) => s + o.total_price, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

    return {
      totalRevenue,
      paidRevenue,
      unpaidRevenue,
      totalExpenses,
      netCash: paidRevenue - totalExpenses,
    };
  }, [orders, expenses]);

  // Payment method comparison for Income & Expenses filtered by DAY / MONTH / RANGE / ALL
  const methodBreakdown = useMemo(() => {
    const matchesPeriod = (isoString: string): boolean => {
      if (chartMode === 'ALL') return true;
      const d = toDateKeyWIB(isoString);
      if (chartMode === 'DAY') return d === chartDay;
      if (chartMode === 'MONTH') return d.startsWith(chartMonth);
      const s = chartRangeStart <= chartRangeEnd ? chartRangeStart : chartRangeEnd;
      const e = chartRangeStart <= chartRangeEnd ? chartRangeEnd : chartRangeStart;
      return d >= s && d <= e;
    };

    const paidOrders = orders.filter(
      (o) =>
        o.order_status !== 'CANCELLED' &&
        o.pay_status === 'PAID' &&
        matchesPeriod(o.order_date)
    );
    const filteredExpenses = expenses.filter((e) => matchesPeriod(e.created_at));

    const incQris = paidOrders
      .filter((o) => o.pay_method === 'QRIS')
      .reduce((s, o) => s + o.total_price, 0);
    const incCash = paidOrders
      .filter((o) => o.pay_method === 'CASH')
      .reduce((s, o) => s + o.total_price, 0);
    const incTransfer = paidOrders
      .filter((o) => o.pay_method === 'TRANSFER')
      .reduce((s, o) => s + o.total_price, 0);
    const incTotalRaw = incQris + incCash + incTransfer;
    const incTotal = Math.max(1, incTotalRaw);

    const expQris = filteredExpenses
      .filter((e) => e.pay_method === 'QRIS')
      .reduce((s, e) => s + e.amount, 0);
    const expCash = filteredExpenses
      .filter((e) => e.pay_method === 'CASH')
      .reduce((s, e) => s + e.amount, 0);
    const expTransfer = filteredExpenses
      .filter((e) => e.pay_method === 'TRANSFER')
      .reduce((s, e) => s + e.amount, 0);
    const expTotalRaw = expQris + expCash + expTransfer;
    const expTotal = Math.max(1, expTotalRaw);

    let periodLabel = 'Semua Periode';
    if (chartMode === 'DAY') {
      periodLabel = formatDayDateWIB(chartDay);
    } else if (chartMode === 'MONTH') {
      const mDate = new Date(`${chartMonth}-15T12:00:00+07:00`);
      periodLabel = Number.isNaN(mDate.getTime())
        ? chartMonth
        : new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Jakarta',
            month: 'long',
            year: 'numeric',
          }).format(mDate);
    } else if (chartMode === 'RANGE') {
      const s = chartRangeStart <= chartRangeEnd ? chartRangeStart : chartRangeEnd;
      const e = chartRangeStart <= chartRangeEnd ? chartRangeEnd : chartRangeStart;
      periodLabel = `${formatShortDateWIB(s)} – ${formatShortDateWIB(e)}`;
    }

    return {
      periodLabel,
      income: {
        qris: incQris,
        cash: incCash,
        transfer: incTransfer,
        total: incTotalRaw,
        qrisPct: Math.round((incQris / incTotal) * 100),
        cashPct: Math.round((incCash / incTotal) * 100),
        transferPct: Math.round((incTransfer / incTotal) * 100),
      },
      expense: {
        qris: expQris,
        cash: expCash,
        transfer: expTransfer,
        total: expTotalRaw,
        qrisPct: Math.round((expQris / expTotal) * 100),
        cashPct: Math.round((expCash / expTotal) * 100),
        transferPct: Math.round((expTransfer / expTotal) * 100),
      },
    };
  }, [orders, expenses, chartMode, chartDay, chartMonth, chartRangeStart, chartRangeEnd]);

  const unpaidOrders = useMemo(
    () => orders.filter((o) => o.pay_status === 'UNPAID' && o.order_status !== 'CANCELLED'),
    [orders]
  );

  // Recap rows per date in selected range
  const recapData = useMemo(() => {
    const dateSet = new Set<string>();
    for (const o of orders) {
      if (o.order_status === 'CANCELLED') continue;
      const d = toDateKeyWIB(o.order_date);
      if (d >= startDate && d <= endDate) dateSet.add(d);
    }
    for (const e of expenses) {
      const d = toDateKeyWIB(e.created_at);
      if (d >= startDate && d <= endDate) dateSet.add(d);
    }
    for (const u of unfulfilledOrders) {
      const d = toDateKeyWIB(u.created_at);
      if (d >= startDate && d <= endDate) dateSet.add(d);
    }
    for (const r of reconciliations) {
      if (r.date >= startDate && r.date <= endDate) dateSet.add(r.date);
    }
    if (todayKey >= startDate && todayKey <= endDate) {
      dateSet.add(todayKey);
    }

    const dates = Array.from(dateSet).sort().reverse();

    const rows = dates.map((date) => {
      const dayOrders = orders.filter(
        (o) => o.order_status !== 'CANCELLED' && toDateKeyWIB(o.order_date) === date
      );
      const dayExpenses = expenses.filter((e) => toDateKeyWIB(e.created_at) === date);
      const dayUnfulfilled = unfulfilledOrders.filter(
        (u) => toDateKeyWIB(u.created_at) === date
      );

      const grossRevenue = dayOrders.reduce((s, o) => s + o.total_price, 0);
      const expenseTotal = dayExpenses.reduce((s, e) => s + e.amount, 0);
      const netProfit = grossRevenue - expenseTotal;
      const portionsSold = dayOrders.reduce(
        (s, o) => s + o.main_qty + (o.ala_carte_qty || 0),
        0
      );
      const unfulfilledQty = dayUnfulfilled.reduce((s, u) => s + (u.qty || 1), 0);
      const unfulfilledValue = dayUnfulfilled.reduce((s, u) => s + u.lost_revenue, 0);

      const sysQris = dayOrders
        .filter((o) => o.pay_status === 'PAID' && o.pay_method === 'QRIS')
        .reduce((s, o) => s + o.total_price, 0);
      const sysCash = dayOrders
        .filter((o) => o.pay_status === 'PAID' && o.pay_method === 'CASH')
        .reduce((s, o) => s + o.total_price, 0);

      const savedRecon = reconciliations.find((r) => r.date === date);
      const draft = draftRecons[date];

      const realQrisVal =
        draft !== undefined
          ? draft.realQris === ''
            ? null
            : Number(draft.realQris) || 0
          : savedRecon?.real_qris ?? null;
      const realCashVal =
        draft !== undefined
          ? draft.realCash === ''
            ? null
            : Number(draft.realCash) || 0
          : savedRecon?.real_cash ?? null;

      const diffQris = realQrisVal !== null ? realQrisVal - sysQris : null;
      const diffCash = realCashVal !== null ? realCashVal - sysCash : null;

      let status: 'BALANCE' | 'LEBIH' | 'KURANG' | 'BELUM_DICEK' = 'BELUM_DICEK';
      if (diffQris !== null || diffCash !== null) {
        const totalDiff = (diffQris || 0) + (diffCash || 0);
        if (totalDiff === 0) status = 'BALANCE';
        else if (totalDiff > 0) status = 'LEBIH';
        else status = 'KURANG';
      }

      return {
        date,
        grossRevenue,
        expenseTotal,
        netProfit,
        portionsSold,
        unfulfilledQty,
        unfulfilledValue,
        sysQris,
        sysCash,
        realQrisVal,
        realCashVal,
        diffQris,
        diffCash,
        status,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        grossRevenue: acc.grossRevenue + r.grossRevenue,
        expenseTotal: acc.expenseTotal + r.expenseTotal,
        netProfit: acc.netProfit + r.netProfit,
        portionsSold: acc.portionsSold + r.portionsSold,
        unfulfilledQty: acc.unfulfilledQty + r.unfulfilledQty,
        sysQris: acc.sysQris + r.sysQris,
        sysCash: acc.sysCash + r.sysCash,
      }),
      {
        grossRevenue: 0,
        expenseTotal: 0,
        netProfit: 0,
        portionsSold: 0,
        unfulfilledQty: 0,
        sysQris: 0,
        sysCash: 0,
      }
    );

    return { rows, totals };
  }, [orders, expenses, unfulfilledOrders, reconciliations, startDate, endDate, todayKey, draftRecons]);

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!desc.trim() || Number.isNaN(numeric) || numeric <= 0) return;
    setSavingExp(true);
    try {
      await onAddExpense({
        description: desc.trim(),
        amount: numeric,
        pay_method: expPayMethod,
      });
      setDesc('');
      setAmount('');
    } finally {
      setSavingExp(false);
    }
  };

  const handleDraftChange = (date: string, field: 'realQris' | 'realCash', value: string) => {
    const savedRecon = reconciliations.find((r) => r.date === date);
    setDraftRecons((prev) => {
      const current = prev[date] || {
        realQris: savedRecon?.real_qris !== null && savedRecon?.real_qris !== undefined ? String(savedRecon.real_qris) : '',
        realCash: savedRecon?.real_cash !== null && savedRecon?.real_cash !== undefined ? String(savedRecon.real_cash) : '',
      };
      return {
        ...prev,
        [date]: {
          ...current,
          [field]: value,
        },
      };
    });
  };

  const handleSaveReconRow = async (date: string) => {
    const savedRecon = reconciliations.find((r) => r.date === date);
    const draft = draftRecons[date];
    const qrisStr =
      draft !== undefined
        ? draft.realQris
        : savedRecon?.real_qris !== null && savedRecon?.real_qris !== undefined
          ? String(savedRecon.real_qris)
          : '';
    const cashStr =
      draft !== undefined
        ? draft.realCash
        : savedRecon?.real_cash !== null && savedRecon?.real_cash !== undefined
          ? String(savedRecon.real_cash)
          : '';

    await onSaveReconciliation({
      date,
      real_qris: qrisStr === '' ? null : Math.max(0, Number(qrisStr) || 0),
      real_cash: cashStr === '' ? null : Math.max(0, Number(cashStr) || 0),
      notes: '',
    });
  };

  const activeMonthLabel = useMemo(() => {
    const d = new Date(`${startDate}T12:00:00+07:00`);
    if (Number.isNaN(d.getTime())) return 'Periode Terpilih';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      month: 'long',
      year: 'numeric',
    }).format(d);
  }, [startDate]);

  return (
    <div className="space-y-6">
      {/* Row 1: Expense Input + Financial Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <PiggyBank className="w-5 h-5 text-ghibli-accent" />
            <h2 className="text-base font-bold text-ghibli-green">Input Pengeluaran Harian</h2>
          </div>
          <form onSubmit={handleSubmitExpense} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Keterangan Pengeluaran
              </label>
              <input
                type="text"
                required
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Misal: Bensin Kurir / Bahan Ayam"
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream focus:outline-none focus:border-ghibli-green"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                  Nominal (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="25000"
                  className="w-full h-11 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream tabular-nums focus:outline-none focus:border-ghibli-green"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                  Sumber Bayar
                </label>
                <select
                  value={expPayMethod}
                  onChange={(e) => setExpPayMethod(e.target.value as PaymentMethod)}
                  className="w-full h-11 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-medium"
                >
                  <option value="CASH">Tunai / Cash</option>
                  <option value="QRIS">QRIS</option>
                  <option value="TRANSFER">Transfer Bank</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingExp}
              className="w-full h-11 bg-ghibli-green text-white font-semibold text-xs rounded-xl hover:bg-ghibli-dark transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {savingExp ? 'Menyimpan...' : 'Simpan Pengeluaran'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-8 bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-ghibli-green">Audit Kas & Riwayat Pengeluaran</h2>
            <p className="text-xs text-ghibli-lightgreen">
              Rekap arus kas keseluruhan dari omset lunas, piutang, dan biaya operasional
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-ghibli-softcream/40 p-3.5 rounded-xl border border-ghibli-warmcream">
              <span className="text-xs text-ghibli-lightgreen font-semibold block">Total Omset</span>
              <span className="text-base font-bold text-ghibli-dark tabular-nums font-mono mt-1 block">
                {formatIDR(summary.totalRevenue)}
              </span>
            </div>
            <div className="bg-ghibli-softcream/40 p-3.5 rounded-xl border border-ghibli-warmcream">
              <span className="text-xs text-ghibli-lightgreen font-semibold block">
                Pengeluaran
              </span>
              <span className="text-base font-bold text-red-700 tabular-nums font-mono mt-1 block">
                {formatIDR(summary.totalExpenses)}
              </span>
            </div>
            <div className="bg-ghibli-softcream/40 p-3.5 rounded-xl border border-ghibli-warmcream">
              <span className="text-xs text-ghibli-lightgreen font-semibold block">
                Piutang (Kasbon)
              </span>
              <span className="text-base font-bold text-amber-700 tabular-nums font-mono mt-1 block">
                {formatIDR(summary.unpaidRevenue)}
              </span>
            </div>
            <div className="bg-ghibli-softgreen/70 p-3.5 rounded-xl border border-ghibli-lightgreen/40">
              <span className="text-xs text-ghibli-green font-semibold block">Kas Bersih</span>
              <span className="text-base font-bold text-ghibli-green tabular-nums font-mono mt-1 block">
                {formatIDR(summary.netCash)}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-56 overflow-y-auto">
            <table className="w-full text-left text-xs text-ghibli-dark">
              <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream sticky top-0">
                <tr>
                  <th className="py-2.5 px-3">Tanggal & Jam</th>
                  <th className="py-2.5 px-3">Keterangan</th>
                  <th className="py-2.5 px-3">Metode</th>
                  <th className="py-2.5 px-3 text-right">Nominal</th>
                  <th className="py-2.5 px-3 text-center w-14">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ghibli-softcream">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-5 text-center text-ghibli-lightgreen">
                      Belum ada pengeluaran dicatat.
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.expense_id}>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {formatShortDateWIB(exp.created_at)} · {formatTimeWIB(exp.created_at)}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{exp.description}</td>
                      <td className="py-2.5 px-3 font-semibold text-ghibli-green">
                        {exp.pay_method}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-red-700 font-mono tabular-nums">
                        {formatIDR(exp.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.expense_id)}
                          className="p-1 text-ghibli-lightgreen hover:text-red-700"
                          aria-label={`Hapus pengeluaran ${exp.description}`}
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
        </section>
      </div>

      {/* Row 2: Payment Method Charts (QRIS vs Tunai vs Transfer) with Customizable Period */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <BarChart3 className="w-5 h-5 text-ghibli-accent mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base font-bold text-ghibli-green">
                Grafik Metode Pembayaran: Pemasukan vs Pengeluaran ({methodBreakdown.periodLabel})
              </h3>
              <p className="text-xs text-ghibli-lightgreen">
                Filter perbandingan QRIS, Tunai & Transfer per hari, per bulan, atau rentang
                tanggal tertentu
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-ghibli-softcream/70 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'DAY', label: 'Per Hari' },
                  { id: 'MONTH', label: 'Per Bulan' },
                  { id: 'RANGE', label: 'Rentang Tanggal' },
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

            {chartMode === 'DAY' && (
              <input
                type="date"
                value={chartDay}
                onChange={(e) => setChartDay(e.target.value)}
                aria-label="Pilih tanggal grafik metode pembayaran"
                className="h-9 px-2.5 border border-ghibli-warmcream rounded-lg bg-ghibli-cream text-xs"
              />
            )}

            {chartMode === 'MONTH' && (
              <input
                type="month"
                value={chartMonth}
                onChange={(e) => setChartMonth(e.target.value)}
                aria-label="Pilih bulan grafik metode pembayaran"
                className="h-9 px-2.5 border border-ghibli-warmcream rounded-lg bg-ghibli-cream text-xs"
              />
            )}

            {chartMode === 'RANGE' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={chartRangeStart}
                  onChange={(e) => setChartRangeStart(e.target.value)}
                  className="h-9 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
                />
                <span className="text-ghibli-lightgreen">s/d</span>
                <input
                  type="date"
                  value={chartRangeEnd}
                  onChange={(e) => setChartRangeEnd(e.target.value)}
                  className="h-9 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
                />
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Income Breakdown */}
          <div className="p-4 rounded-xl bg-ghibli-cream border border-ghibli-warmcream space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-ghibli-green">Pemasukan (Lunas)</span>
              <span className="text-xs font-bold font-mono tabular-nums text-ghibli-dark">
                Total: {formatIDR(methodBreakdown.income.total)}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">QRIS / Digital</span>
                  <span className="font-mono tabular-nums font-bold text-ghibli-green">
                    {formatIDR(methodBreakdown.income.qris)} ({methodBreakdown.income.qrisPct}%)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-ghibli-softcream overflow-hidden">
                  <div
                    className="h-full bg-[#4A6B53] rounded-full transition-all"
                    style={{ width: `${methodBreakdown.income.qrisPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">Tunai / Cash</span>
                  <span className="font-mono tabular-nums font-bold text-ghibli-accent">
                    {formatIDR(methodBreakdown.income.cash)} ({methodBreakdown.income.cashPct}%)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-ghibli-softcream overflow-hidden">
                  <div
                    className="h-full bg-[#D9825B] rounded-full transition-all"
                    style={{ width: `${methodBreakdown.income.cashPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">Transfer Bank</span>
                  <span className="font-mono tabular-nums font-bold text-ghibli-lightgreen">
                    {formatIDR(methodBreakdown.income.transfer)} ({methodBreakdown.income.transferPct}%)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-ghibli-softcream overflow-hidden">
                  <div
                    className="h-full bg-[#6B8E72] rounded-full transition-all"
                    style={{ width: `${methodBreakdown.income.transferPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Expense Breakdown */}
          <div className="p-4 rounded-xl bg-ghibli-cream border border-ghibli-warmcream space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-red-800">Pengeluaran Operasional</span>
              <span className="text-xs font-bold font-mono tabular-nums text-ghibli-dark">
                Total: {formatIDR(methodBreakdown.expense.total)}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">QRIS / Digital</span>
                  <span className="font-mono tabular-nums font-bold text-ghibli-green">
                    {formatIDR(methodBreakdown.expense.qris)} ({methodBreakdown.expense.qrisPct}%)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-ghibli-softcream overflow-hidden">
                  <div
                    className="h-full bg-[#4A6B53] rounded-full transition-all"
                    style={{ width: `${methodBreakdown.expense.qrisPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">Tunai / Cash</span>
                  <span className="font-mono tabular-nums font-bold text-ghibli-accent">
                    {formatIDR(methodBreakdown.expense.cash)} ({methodBreakdown.expense.cashPct}%)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-ghibli-softcream overflow-hidden">
                  <div
                    className="h-full bg-[#D9825B] rounded-full transition-all"
                    style={{ width: `${methodBreakdown.expense.cashPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold">Transfer Bank</span>
                  <span className="font-mono tabular-nums font-bold text-ghibli-lightgreen">
                    {formatIDR(methodBreakdown.expense.transfer)} (
                    {methodBreakdown.expense.transferPct}%)
                  </span>
                </div>
                <div className="h-3 rounded-full bg-ghibli-softcream overflow-hidden">
                  <div
                    className="h-full bg-[#6B8E72] rounded-full transition-all"
                    style={{ width: `${methodBreakdown.expense.transferPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Row 3: Unpaid / Kasbon Orders with Day & Date */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-3">
        <div>
          <h3 className="text-base font-bold text-ghibli-green">
            Daftar Tagihan Belum Dibayar (Kasbon / COD)
          </h3>
          <p className="text-xs text-ghibli-lightgreen">
            Menampilkan hari dan tanggal pesanan agar penagihan kasbon mudah dilacak
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-ghibli-dark">
            <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream">
              <tr>
                <th className="py-2.5 px-3">Hari & Tanggal</th>
                <th className="py-2.5 px-3">Pemesan</th>
                <th className="py-2.5 px-3">Tujuan Kos</th>
                <th className="py-2.5 px-3">Menu</th>
                <th className="py-2.5 px-3 text-right">Tagihan</th>
                <th className="py-2.5 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ghibli-softcream">
              {unpaidOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-ghibli-lightgreen">
                    Tidak ada tagihan kasbon yang tertunda.
                  </td>
                </tr>
              ) : (
                unpaidOrders.map((order) => (
                  <tr key={order.order_id}>
                    <td className="py-2.5 px-3 font-medium text-ghibli-green whitespace-nowrap">
                      {formatDayDateWIB(order.order_date)} · {formatTimeWIB(order.order_date)} WIB
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold">{order.customer_name}</div>
                      <div className="text-[11px] text-ghibli-lightgreen tabular-nums">
                        {order.phone_number}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">{order.address_text}</td>
                    <td className="py-2.5 px-3">{order.items_summary}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-amber-800 font-mono tabular-nums">
                      {formatIDR(order.total_price)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onTogglePayment(order.order_id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-ghibli-green text-white font-semibold rounded-lg hover:bg-ghibli-dark whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Tandai Lunas
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Row 4: Monthly/Range Recapitulation & Real Cash Reconciliation */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ghibli-green">
              Rekapitulasi Keuangan & Rekonsiliasi Kas Real ({activeMonthLabel})
            </h3>
            <p className="text-xs text-ghibli-lightgreen">
              Bandingkan penjualan QRIS & Tunai di sistem dengan uang nyata di kantong/rekening
              untuk mengecek selisih kurang atau lebih
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="font-semibold text-ghibli-green">Dari:</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 px-2.5 border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
            />
            <label className="font-semibold text-ghibli-green">Sampai:</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 px-2.5 border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-ghibli-dark">
            <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream">
              <tr>
                <th className="py-3 px-2.5 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Pendapatan Kotor</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Pengeluaran</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Laba Bersih</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap">Porsi Terjual</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap">Gagal / Habis</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">QRIS (Sistem)</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Tunai (Sistem)</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Uang Real QRIS</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Uang Real Tunai</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Selisih Real</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap">Status</th>
                <th className="py-3 px-2.5 text-center whitespace-nowrap">Simpan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ghibli-softcream">
              {recapData.rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-ghibli-lightgreen">
                    Tidak ada transaksi pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                recapData.rows.map((row) => {
                  const totalDiff = (row.diffQris || 0) + (row.diffCash || 0);
                  const savedRecon = reconciliations.find((r) => r.date === row.date);
                  const draft = draftRecons[row.date];
                  const qrisInput =
                    draft !== undefined
                      ? draft.realQris
                      : savedRecon?.real_qris !== null && savedRecon?.real_qris !== undefined
                        ? String(savedRecon.real_qris)
                        : '';
                  const cashInput =
                    draft !== undefined
                      ? draft.realCash
                      : savedRecon?.real_cash !== null && savedRecon?.real_cash !== undefined
                        ? String(savedRecon.real_cash)
                        : '';

                  return (
                    <tr key={row.date} className="hover:bg-ghibli-cream/50">
                      <td className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                        {formatDayDateWIB(row.date)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold">
                        {formatIDR(row.grossRevenue)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-red-700">
                        {formatIDR(row.expenseTotal)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-ghibli-green">
                        {formatIDR(row.netProfit)}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono tabular-nums font-bold">
                        {row.portionsSold}
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-amber-800">
                        {row.unfulfilledQty}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {formatIDR(row.sysQris)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {formatIDR(row.sysCash)}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <input
                          type="number"
                          min={0}
                          value={qrisInput}
                          onChange={(e) =>
                            handleDraftChange(row.date, 'realQris', e.target.value)
                          }
                          placeholder="Rp real"
                          className="w-24 h-8 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream font-mono tabular-nums text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-2.5">
                        <input
                          type="number"
                          min={0}
                          value={cashInput}
                          onChange={(e) =>
                            handleDraftChange(row.date, 'realCash', e.target.value)
                          }
                          placeholder="Rp real"
                          className="w-24 h-8 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream font-mono tabular-nums text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.status === 'BELUM_DICEK' ? (
                          <span className="text-ghibli-lightgreen">-</span>
                        ) : (
                          <div>
                            <div
                              className={`font-bold ${
                                totalDiff === 0
                                  ? 'text-emerald-700'
                                  : totalDiff > 0
                                    ? 'text-sky-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {totalDiff > 0 ? `+${formatIDR(totalDiff)}` : formatIDR(totalDiff)}
                            </div>
                            <div className="text-[10px] text-ghibli-lightgreen">
                              Q:{row.diffQris !== null ? row.diffQris.toLocaleString('id-ID') : '-'} ·
                              T:{row.diffCash !== null ? row.diffCash.toLocaleString('id-ID') : '-'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                        {row.status === 'BALANCE' && (
                          <span className="px-2 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                            BALANCE
                          </span>
                        )}
                        {row.status === 'LEBIH' && (
                          <span className="px-2 py-1 rounded bg-sky-50 text-sky-800 border border-sky-200 font-bold">
                            SELISIH (+LEBIH)
                          </span>
                        )}
                        {row.status === 'KURANG' && (
                          <span className="px-2 py-1 rounded bg-red-50 text-red-700 border border-red-200 font-bold">
                            SELISIH (-KURANG)
                          </span>
                        )}
                        {row.status === 'BELUM_DICEK' && (
                          <span className="text-ghibli-lightgreen">Belum Dicek</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleSaveReconRow(row.date)}
                          className="p-1.5 rounded-lg bg-ghibli-green text-white hover:bg-ghibli-dark"
                          title="Simpan uang real tanggal ini"
                        >
                          <Save className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {recapData.rows.length > 0 && (
              <tfoot className="bg-ghibli-softcream/70 font-bold text-ghibli-dark border-t-2 border-ghibli-warmcream">
                <tr>
                  <td className="py-3 px-2.5">TOTAL PERIODE</td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums">
                    {formatIDR(recapData.totals.grossRevenue)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-red-700">
                    {formatIDR(recapData.totals.expenseTotal)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums text-ghibli-green">
                    {formatIDR(recapData.totals.netProfit)}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono tabular-nums">
                    {recapData.totals.portionsSold}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono tabular-nums text-amber-800">
                    {recapData.totals.unfulfilledQty}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums">
                    {formatIDR(recapData.totals.sysQris)}
                  </td>
                  <td className="py-3 px-2.5 text-right font-mono tabular-nums">
                    {formatIDR(recapData.totals.sysCash)}
                  </td>
                  <td colSpan={5} className="py-3 px-2.5 text-xs font-normal text-ghibli-lightgreen">
                    Isi Uang Real QRIS & Tunai lalu klik ikon Simpan untuk cek status BALANCE
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
};
