import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Database,
  ExternalLink,
  Flame,
  History,
  ListChecks,
  Megaphone,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  TrainFront,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  DailyOperationalLog,
  MarketingScheduleItem,
  OperationalStage,
  SopItem,
} from '../types';
import { formatDayDateWIB, getTodayKeyWIB } from '../utils/format';

interface SopScheduleViewProps {
  marketingSchedule: MarketingScheduleItem[];
  sopList: SopItem[];
  operationalLogs: DailyOperationalLog[];
  storageMode?: 'mysql' | 'json';
  counts: {
    customers: number;
    couriers: number;
    orders: number;
    routes: number;
  };
  onStampOperational: (stage: OperationalStage) => Promise<void>;
  onResetOperational: () => Promise<void>;
  onAddMarketing: (payload: {
    scheduled_date: string;
    activity: string;
    video_url: string;
  }) => Promise<void>;
  onUpdateMarketing: (
    id: number,
    payload: Partial<
      Pick<MarketingScheduleItem, 'scheduled_date' | 'activity' | 'video_url' | 'completed'>
    >
  ) => Promise<void>;
  onDeleteMarketing: (id: number) => Promise<void>;
  onAddSop: (payload: {
    instruction: string;
    start_time: string;
    end_time: string;
  }) => Promise<void>;
  onUpdateSop: (
    id: number,
    payload: Partial<Pick<SopItem, 'instruction' | 'start_time' | 'end_time' | 'done_today'>>
  ) => Promise<void>;
  onDeleteSop: (id: number) => Promise<void>;
  onResetClean: () => Promise<void>;
}

type StationVisualState = 'idle' | 'in_progress' | 'done';

function formatExactTimeWIB(isoString: string | null): string {
  if (!isoString) return '--:--:--';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

function formatDurationLabel(
  startIso: string | null,
  endIso: string | null,
  isToday: boolean
): string {
  if (!startIso) return '-';
  if (!endIso) {
    if (!isToday) return 'Belum selesai';
    const diffMs = Date.now() - new Date(startIso).getTime();
    if (Number.isNaN(diffMs) || diffMs < 0) return 'Berjalan';
    const totalMins = Math.floor(diffMs / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return hours > 0 ? `Berjalan · ${hours}j ${mins}m` : `Berjalan · ${mins}m`;
  }

  const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return '-';
  const totalSeconds = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) return `${hours} jam ${mins} mnt`;
  if (mins > 0) return `${mins} mnt ${secs} dtk`;
  return `${secs} detik`;
}

export const SopScheduleView: React.FC<SopScheduleViewProps> = ({
  marketingSchedule,
  sopList,
  operationalLogs,
  storageMode,
  counts,
  onStampOperational,
  onResetOperational,
  onAddMarketing,
  onUpdateMarketing,
  onDeleteMarketing,
  onAddSop,
  onUpdateSop,
  onDeleteSop,
  onResetClean,
}) => {
  const todayKey = getTodayKeyWIB();
  const [stampingStage, setStampingStage] = useState<OperationalStage | null>(null);
  const [confirmCleanReset, setConfirmCleanReset] = useState(false);
  const [resettingClean, setResettingClean] = useState(false);

  const [opViewMode, setOpViewMode] = useState<'RECENT_5' | 'ALL'>('RECENT_5');
  const [opSearchDate, setOpSearchDate] = useState('');

  const [schedDate, setSchedDate] = useState(todayKey);
  const [activity, setActivity] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [marketingTab, setMarketingTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');

  const [editingMktId, setEditingMktId] = useState<number | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editActivity, setEditActivity] = useState('');
  const [editVideoUrl, setEditVideoUrl] = useState('');

  const [sopText, setSopText] = useState('');
  const [sopStart, setSopStart] = useState('08:00');
  const [sopEnd, setSopEnd] = useState('17:00');

  const [editingSopId, setEditingSopId] = useState<number | null>(null);
  const [editSopText, setEditSopText] = useState('');
  const [editSopStart, setEditSopStart] = useState('');
  const [editSopEnd, setEditSopEnd] = useState('');

  const todayOpLog: DailyOperationalLog = useMemo(() => {
    const found = operationalLogs.find((l) => l.date === todayKey);
    return (
      found || {
        date: todayKey,
        mulai_at: null,
        produksi_at: null,
        selesai_produksi_at: null,
        start_pengantaran_at: null,
        selesai_operasional_at: null,
      }
    );
  }, [operationalLogs, todayKey]);

  const stations = useMemo(() => {
    const defs: Array<{
      stage: OperationalStage;
      label: string;
      recordedAt: string | null;
      icon: React.ReactNode;
    }> = [
      {
        stage: 'mulai',
        label: 'Mulai',
        recordedAt: todayOpLog.mulai_at,
        icon: <Play className="w-4 h-4 shrink-0" />,
      },
      {
        stage: 'produksi',
        label: 'Produksi',
        recordedAt: todayOpLog.produksi_at,
        icon: <Flame className="w-4 h-4 shrink-0" />,
      },
      {
        stage: 'selesai_produksi',
        label: 'Selesai Produksi',
        recordedAt: todayOpLog.selesai_produksi_at,
        icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
      },
      {
        stage: 'start_pengantaran',
        label: 'Start Pengantaran',
        recordedAt: todayOpLog.start_pengantaran_at,
        icon: <Truck className="w-4 h-4 shrink-0" />,
      },
      {
        stage: 'selesai_operasional',
        label: 'Selesai Operasional',
        recordedAt: todayOpLog.selesai_operasional_at,
        icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
      },
    ];

    const anyStarted = defs.some((d) => Boolean(d.recordedAt));
    const firstUncompletedIdx = defs.findIndex((d) => !d.recordedAt);

    return defs.map((d, idx) => {
      let state: StationVisualState = 'idle';
      if (d.recordedAt) {
        state = 'done';
      } else if (anyStarted && idx === firstUncompletedIdx) {
        state = 'in_progress';
      }
      return { ...d, state };
    });
  }, [todayOpLog]);

  const todayDurationLabel = formatDurationLabel(
    todayOpLog.mulai_at,
    todayOpLog.selesai_operasional_at,
    true
  );

  const displayedOperationalLogs = useMemo(() => {
    const sorted = operationalLogs
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));

    if (opSearchDate.trim()) {
      return sorted.filter((l) => l.date === opSearchDate.trim());
    }
    if (opViewMode === 'RECENT_5') {
      return sorted.slice(0, 5);
    }
    return sorted;
  }, [operationalLogs, opViewMode, opSearchDate]);

  const handleStamp = async (stage: OperationalStage) => {
    setStampingStage(stage);
    try {
      await onStampOperational(stage);
    } finally {
      setStampingStage(null);
    }
  };

  const activeMarketing = useMemo(
    () =>
      marketingSchedule
        .filter((m) => !m.completed)
        .slice()
        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date)),
    [marketingSchedule]
  );

  const completedMarketing = useMemo(
    () =>
      marketingSchedule
        .filter((m) => m.completed)
        .slice()
        .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date)),
    [marketingSchedule]
  );

  const displayedMarketing =
    marketingTab === 'ACTIVE' ? activeMarketing : completedMarketing;

  const handleAddMarketing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedDate || !activity.trim()) return;
    await onAddMarketing({
      scheduled_date: schedDate,
      activity: activity.trim(),
      video_url: videoUrl.trim(),
    });
    setActivity('');
    setVideoUrl('');
  };

  const startEditMarketing = (row: MarketingScheduleItem) => {
    setEditingMktId(row.id);
    setEditDate(row.scheduled_date);
    setEditActivity(row.activity);
    setEditVideoUrl(row.video_url || '');
  };

  const saveEditMarketing = async (id: number) => {
    if (!editDate || !editActivity.trim()) return;
    await onUpdateMarketing(id, {
      scheduled_date: editDate,
      activity: editActivity.trim(),
      video_url: editVideoUrl.trim(),
    });
    setEditingMktId(null);
  };

  const handleAddSop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sopText.trim()) return;
    await onAddSop({
      instruction: sopText.trim(),
      start_time: sopStart || '08:00',
      end_time: sopEnd || '17:00',
    });
    setSopText('');
  };

  const startEditSop = (row: SopItem) => {
    setEditingSopId(row.id);
    setEditSopText(row.instruction);
    setEditSopStart(row.start_time);
    setEditSopEnd(row.end_time);
  };

  const saveEditSop = async (id: number) => {
    if (!editSopText.trim()) return;
    await onUpdateSop(id, {
      instruction: editSopText.trim(),
      start_time: editSopStart,
      end_time: editSopEnd,
    });
    setEditingSopId(null);
  };

  const getConnectorClass = (
    left: StationVisualState,
    right: StationVisualState
  ): string => {
    if (left === 'done' && right === 'done') {
      return 'from-sky-500 via-cyan-400 to-blue-600 shadow-[0_0_10px_rgba(14,165,233,0.45)]';
    }
    if (left === 'done' && right === 'in_progress') {
      return 'from-sky-500 via-cyan-400 to-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.4)]';
    }
    return 'from-slate-200 to-slate-300';
  };

  return (
    <div className="space-y-6">
      {/* Futuristic Train-to-Station Operational Tracker */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-ghibli-green flex items-center gap-2">
              <TrainFront className="w-5 h-5 text-ghibli-accent shrink-0" />
              <span>Operasional Hari Ini · {formatDayDateWIB(todayKey)}</span>
            </h2>
            <p className="text-xs text-ghibli-lightgreen mt-0.5">
              Tanggal berganti otomatis setiap hari · Abu = Belum Mulai · Kuning = Proses · Biru =
              Selesai
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            {todayOpLog.mulai_at && (
              <span className="text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-lg tabular-nums font-mono">
                Total Durasi: {todayDurationLabel}
              </span>
            )}
            <button
              type="button"
              onClick={onResetOperational}
              className="px-3 py-1.5 text-xs font-semibold text-ghibli-green border border-ghibli-warmcream rounded-lg hover:bg-ghibli-softcream/60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Hari Ini
            </button>
          </div>
        </div>

        {/* Train-to-Station Pipeline */}
        <div className="flex flex-col lg:flex-row lg:items-stretch gap-2 lg:gap-0">
          {stations.map((item, idx) => {
            const isLoading = stampingStage === item.stage;
            const nextItem = stations[idx + 1];

            const cardClasses =
              item.state === 'done'
                ? 'bg-gradient-to-br from-sky-500 to-blue-600 text-white border-sky-400 shadow-[0_6px_18px_-4px_rgba(14,165,233,0.45)]'
                : item.state === 'in_progress'
                  ? 'bg-gradient-to-br from-amber-300 via-amber-400 to-yellow-400 text-amber-950 border-amber-500 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.4)]'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:border-slate-400 hover:bg-slate-200/70';

            const statusText =
              item.state === 'done'
                ? 'Selesai'
                : item.state === 'in_progress'
                  ? 'Proses Berjalan'
                  : 'Belum Mulai';

            return (
              <React.Fragment key={item.stage}>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleStamp(item.stage)}
                  className={`flex-1 min-w-0 p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between min-h-[108px] ${cardClasses}`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wide ${
                        item.state === 'done'
                          ? 'text-sky-100'
                          : item.state === 'in_progress'
                            ? 'text-amber-900'
                            : 'text-slate-500'
                      }`}
                    >
                      Stasiun {idx + 1} · {statusText}
                    </span>
                    {item.state === 'in_progress' ? (
                      <TrainFront className="w-4 h-4 shrink-0 text-amber-950" />
                    ) : (
                      item.icon
                    )}
                  </div>

                  <div className="mt-2.5">
                    <div className="text-sm font-bold leading-snug">{item.label}</div>
                    <div
                      className={`text-xs font-mono tabular-nums mt-1 ${
                        item.state === 'done'
                          ? 'text-white font-bold'
                          : item.state === 'in_progress'
                            ? 'text-amber-950 font-semibold'
                            : 'text-slate-500'
                      }`}
                    >
                      {isLoading
                        ? 'Merekam...'
                        : item.recordedAt
                          ? `${formatExactTimeWIB(item.recordedAt)} WIB`
                          : item.state === 'in_progress'
                            ? 'Klik saat tahap ini selesai'
                            : 'Klik untuk rekam jam'}
                    </div>
                  </div>
                </button>

                {nextItem && (
                  <>
                    <div className="hidden lg:flex items-center justify-center px-1 shrink-0">
                      <div
                        className={`h-1.5 w-6 rounded-full bg-gradient-to-r ${getConnectorClass(
                          item.state,
                          nextItem.state
                        )}`}
                      />
                      <ArrowRight
                        className={`w-4 h-4 -ml-1 shrink-0 ${
                          nextItem.state === 'done'
                            ? 'text-blue-600'
                            : nextItem.state === 'in_progress'
                              ? 'text-amber-500'
                              : 'text-slate-300'
                        }`}
                      />
                    </div>

                    <div className="flex lg:hidden flex-col items-center justify-center py-0.5">
                      <div
                        className={`w-1.5 h-4 rounded-full bg-gradient-to-b ${getConnectorClass(
                          item.state,
                          nextItem.state
                        )}`}
                      />
                      <ArrowDown
                        className={`w-4 h-4 -mt-1 ${
                          nextItem.state === 'done'
                            ? 'text-blue-600'
                            : nextItem.state === 'in_progress'
                              ? 'text-amber-500'
                              : 'text-slate-300'
                        }`}
                      />
                    </div>
                  </>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Operational History Logs */}
        <div className="pt-3 border-t border-ghibli-softcream space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-ghibli-green">
                Rekaman Jam & Total Durasi Operasional
              </h3>
              <p className="text-xs text-ghibli-lightgreen">
                Default menampilkan 5 hari terakhir · Pilih History atau cari tanggal tertentu
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-ghibli-softcream/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setOpSearchDate('');
                    setOpViewMode('RECENT_5');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    opViewMode === 'RECENT_5' && !opSearchDate
                      ? 'bg-ghibli-green text-white'
                      : 'text-ghibli-green hover:bg-white/70'
                  }`}
                >
                  5 Hari Terakhir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpSearchDate('');
                    setOpViewMode('ALL');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors flex items-center gap-1 whitespace-nowrap ${
                    opViewMode === 'ALL' && !opSearchDate
                      ? 'bg-ghibli-green text-white'
                      : 'text-ghibli-green hover:bg-white/70'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Semua History ({operationalLogs.length})
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-ghibli-green shrink-0" />
                <input
                  type="date"
                  value={opSearchDate}
                  onChange={(e) => setOpSearchDate(e.target.value)}
                  aria-label="Cari rekaman operasional berdasarkan tanggal"
                  className="h-8 px-2 text-xs border border-ghibli-warmcream rounded-lg bg-ghibli-cream"
                />
                {opSearchDate && (
                  <button
                    type="button"
                    onClick={() => setOpSearchDate('')}
                    className="text-xs text-ghibli-accent font-semibold hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-ghibli-warmcream rounded-xl">
            <table className="w-full text-left text-xs text-ghibli-dark">
              <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold">
                <tr>
                  <th className="py-2.5 px-3 whitespace-nowrap">Tanggal</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Mulai</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Produksi</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Selesai Produksi</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Start Pengantaran</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Selesai Operasional</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Durasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ghibli-softcream bg-white">
                {displayedOperationalLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-ghibli-lightgreen">
                      Tidak ada rekaman operasional pada tanggal yang dicari.
                    </td>
                  </tr>
                ) : (
                  displayedOperationalLogs.map((log) => {
                    const isToday = log.date === todayKey;
                    const dur = formatDurationLabel(
                      log.mulai_at,
                      log.selesai_operasional_at,
                      isToday
                    );
                    return (
                      <tr key={log.date} className={isToday ? 'bg-sky-50/40' : ''}>
                        <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                          {formatDayDateWIB(log.date)}
                          {isToday && (
                            <span className="ml-1.5 text-[11px] font-bold text-sky-700">
                              (Hari Ini)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          {formatExactTimeWIB(log.mulai_at)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          {formatExactTimeWIB(log.produksi_at)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          {formatExactTimeWIB(log.selesai_produksi_at)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          {formatExactTimeWIB(log.start_pengantaran_at)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap font-bold text-sky-700">
                          {formatExactTimeWIB(log.selesai_operasional_at)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap font-bold text-ghibli-green">
                          {dur}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Marketing & SOP Card */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-4 sm:p-6 space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-ghibli-accent shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-ghibli-green">
                Jadwal Marketing & Referensi Video
              </h3>
            </div>

            <div className="flex items-center gap-1 p-1 bg-ghibli-softcream/70 rounded-lg">
              <button
                type="button"
                onClick={() => setMarketingTab('ACTIVE')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  marketingTab === 'ACTIVE'
                    ? 'bg-ghibli-green text-white'
                    : 'text-ghibli-green hover:bg-white/70'
                }`}
              >
                Jadwal Aktif ({activeMarketing.length})
              </button>
              <button
                type="button"
                onClick={() => setMarketingTab('HISTORY')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1 whitespace-nowrap ${
                  marketingTab === 'HISTORY'
                    ? 'bg-ghibli-green text-white'
                    : 'text-ghibli-green hover:bg-white/70'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                History ({completedMarketing.length})
              </button>
            </div>
          </div>

          {marketingTab === 'ACTIVE' && (
            <form
              onSubmit={handleAddMarketing}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
            >
              <input
                type="date"
                required
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                className="lg:col-span-3 h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
              />
              <input
                type="text"
                required
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                placeholder="Agenda promosi / konten..."
                className="lg:col-span-4 h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
              />
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="Link referensi video (https://...)"
                className="lg:col-span-3 h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
              />
              <button
                type="submit"
                className="lg:col-span-2 h-10 px-3 bg-ghibli-green text-white text-xs font-semibold rounded-xl hover:bg-ghibli-dark transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tambah
              </button>
            </form>
          )}

          <div className="overflow-x-auto border border-ghibli-warmcream rounded-xl">
            <table className="w-full text-left text-xs text-ghibli-dark">
              <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold">
                <tr>
                  <th className="py-3 px-3 whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-3">Agenda Kegiatan Promosi</th>
                  <th className="py-3 px-3 whitespace-nowrap">Link Referensi Video</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ghibli-softcream bg-white">
                {displayedMarketing.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-ghibli-lightgreen">
                      {marketingTab === 'ACTIVE'
                        ? 'Tidak ada jadwal marketing aktif. Tambahkan jadwal baru di atas.'
                        : 'Belum ada riwayat jadwal marketing yang selesai.'}
                    </td>
                  </tr>
                ) : (
                  displayedMarketing.map((row) => {
                    const isEditing = editingMktId === row.id;
                    return (
                      <tr key={row.id}>
                        <td className="py-3 px-3 font-semibold whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="h-8 px-2 border border-ghibli-warmcream rounded text-xs bg-ghibli-cream"
                            />
                          ) : (
                            formatDayDateWIB(row.scheduled_date)
                          )}
                        </td>
                        <td className="py-3 px-3 min-w-[200px]">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editActivity}
                              onChange={(e) => setEditActivity(e.target.value)}
                              className="w-full h-8 px-2 border border-ghibli-warmcream rounded text-xs bg-ghibli-cream"
                            />
                          ) : (
                            row.activity
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="url"
                              value={editVideoUrl}
                              onChange={(e) => setEditVideoUrl(e.target.value)}
                              placeholder="https://..."
                              className="w-full h-8 px-2 border border-ghibli-warmcream rounded text-xs bg-ghibli-cream"
                            />
                          ) : row.video_url ? (
                            <a
                              href={row.video_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-ghibli-accent font-semibold hover:underline"
                            >
                              <span>Buka Video</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="text-ghibli-lightgreen">-</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => saveEditMarketing(row.id)}
                                  className="px-2 py-1 bg-ghibli-green text-white rounded text-[11px] font-semibold flex items-center gap-1"
                                >
                                  <Save className="w-3 h-3" />
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingMktId(null)}
                                  className="p-1 text-ghibli-lightgreen hover:text-ghibli-dark"
                                  aria-label="Batal edit"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEditMarketing(row)}
                                  className="p-1.5 text-ghibli-green hover:bg-ghibli-softgreen rounded"
                                  title="Edit jadwal"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {marketingTab === 'ACTIVE' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateMarketing(row.id, { completed: true })
                                    }
                                    className="px-2.5 py-1 bg-ghibli-accent text-white rounded text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    Selesai
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateMarketing(row.id, { completed: false })
                                    }
                                    className="px-2.5 py-1 bg-ghibli-green text-white rounded text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    Aktifkan
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDeleteMarketing(row.id)}
                                  className="p-1.5 text-ghibli-lightgreen hover:text-red-700"
                                  title="Hapus permanen"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Operational SOP Guidelines Table */}
        <div className="space-y-3 pt-4 border-t border-ghibli-softcream">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-ghibli-accent shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-ghibli-green">
                Daftar Panduan SOP Dapur & Pengantaran
              </h3>
            </div>
            <span className="text-xs text-ghibli-lightgreen">
              {sopList.filter((s) => s.done_today).length}/{sopList.length} poin dicek hari ini
            </span>
          </div>

          <form
            onSubmit={handleAddSop}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
          >
            <div className="lg:col-span-2 flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-ghibli-green">Mulai:</span>
              <input
                type="time"
                required
                value={sopStart}
                onChange={(e) => setSopStart(e.target.value)}
                className="flex-1 min-w-0 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-mono"
              />
            </div>
            <div className="lg:col-span-2 flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-ghibli-green">Selesai:</span>
              <input
                type="time"
                required
                value={sopEnd}
                onChange={(e) => setSopEnd(e.target.value)}
                className="flex-1 min-w-0 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-mono"
              />
            </div>
            <input
              type="text"
              required
              value={sopText}
              onChange={(e) => setSopText(e.target.value)}
              placeholder="Tulis instruksi SOP dapur/pengantaran..."
              className="sm:col-span-2 lg:col-span-6 h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
            />
            <button
              type="submit"
              className="sm:col-span-2 lg:col-span-2 h-10 px-3 bg-ghibli-green text-white text-xs font-semibold rounded-xl hover:bg-ghibli-dark transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah SOP
            </button>
          </form>

          <div className="overflow-x-auto border border-ghibli-warmcream rounded-xl">
            <table className="w-full text-left text-xs text-ghibli-dark">
              <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold">
                <tr>
                  <th className="py-3 px-3 w-12 text-center">No</th>
                  <th className="py-3 px-3 whitespace-nowrap">Target Jam (WIB)</th>
                  <th className="py-3 px-3">Instruksi Standar Operasional (SOP)</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">Cek Hari Ini</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ghibli-softcream bg-white">
                {sopList.map((row, idx) => {
                  const isEditing = editingSopId === row.id;
                  return (
                    <tr key={row.id} className={row.done_today ? 'bg-emerald-50/30' : ''}>
                      <td className="py-3 px-3 text-center font-bold tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="time"
                              value={editSopStart}
                              onChange={(e) => setEditSopStart(e.target.value)}
                              className="h-8 px-1 border border-ghibli-warmcream rounded text-xs bg-ghibli-cream"
                            />
                            <span>-</span>
                            <input
                              type="time"
                              value={editSopEnd}
                              onChange={(e) => setEditSopEnd(e.target.value)}
                              className="h-8 px-1 border border-ghibli-warmcream rounded text-xs bg-ghibli-cream"
                            />
                          </div>
                        ) : (
                          <span className="font-semibold text-ghibli-green">
                            {row.start_time} – {row.end_time}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 min-w-[220px]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editSopText}
                            onChange={(e) => setEditSopText(e.target.value)}
                            className="w-full h-8 px-2 border border-ghibli-warmcream rounded text-xs bg-ghibli-cream"
                          />
                        ) : (
                          <span className={row.done_today ? 'line-through text-ghibli-lightgreen' : ''}>
                            {row.instruction}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onUpdateSop(row.id, { done_today: !row.done_today })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                            row.done_today
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-ghibli-softcream text-ghibli-dark border border-ghibli-warmcream'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {row.done_today ? 'Selesai' : 'Tandai'}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => saveEditSop(row.id)}
                                className="px-2 py-1 bg-ghibli-green text-white rounded text-[11px] font-semibold"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSopId(null)}
                                className="p-1 text-ghibli-lightgreen hover:text-ghibli-dark"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditSop(row)}
                                className="p-1.5 text-ghibli-green hover:bg-ghibli-softgreen rounded"
                                title="Edit SOP"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSop(row.id)}
                                className="p-1.5 text-ghibli-lightgreen hover:text-red-700"
                                aria-label={`Hapus SOP ${idx + 1}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Schema Alignment Summary (arefood_route_db) */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-4 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-ghibli-accent shrink-0" />
            <h3 className="text-sm font-bold text-ghibli-green">
              Struktur Entitas Basis Data Geospasial (arefood_route_db)
            </h3>
          </div>
          <span
            className={`text-xs font-semibold ${
              storageMode === 'mysql' ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {storageMode === 'mysql'
              ? 'Terhubung langsung ke MySQL Laragon (arefood_route_db)'
              : 'Mode File Lokal (data/arefood_db.json) · Nyalakan MySQL Laragon untuk sinkron ke phpMyAdmin'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-ghibli-cream border border-ghibli-warmcream">
            <p className="font-bold text-ghibli-green font-mono">customers</p>
            <p className="text-ghibli-lightgreen mt-1">
              customer_id (PK), customer_name, phone_number, address_text, location: POINT
            </p>
            <p className="font-bold text-ghibli-dark mt-2 tabular-nums">
              {counts.customers} data tersimpan
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-ghibli-cream border border-ghibli-warmcream">
            <p className="font-bold text-ghibli-green font-mono">couriers</p>
            <p className="text-ghibli-lightgreen mt-1">
              courier_id (PK), courier_name, phone_number, vehicle_number, status ENUM
            </p>
            <p className="font-bold text-ghibli-dark mt-2 tabular-nums">
              {counts.couriers} kurir aktif
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-ghibli-cream border border-ghibli-warmcream">
            <p className="font-bold text-ghibli-green font-mono">orders</p>
            <p className="text-ghibli-lightgreen mt-1">
              order_id (PK), customer_id (FK), order_date, total_price, order_status ENUM
            </p>
            <p className="font-bold text-ghibli-dark mt-2 tabular-nums">
              {counts.orders} transaksi pesanan
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-ghibli-cream border border-ghibli-warmcream">
            <p className="font-bold text-ghibli-green font-mono">delivery_routes</p>
            <p className="text-ghibli-lightgreen mt-1">
              route_id (PK), order_id (FK), courier_id (FK), destination_point: POINT,
              route_sequence, estimated_distance
            </p>
            <p className="font-bold text-ghibli-dark mt-2 tabular-nums">
              {counts.routes} titik rute
            </p>
          </div>
        </div>
        <div className="pt-3 border-t border-ghibli-softcream flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-ghibli-lightgreen">
            Ingin mulai berjualan dari awal dengan data kosong? Tombol di samping akan membersihkan
            semua transaksi uji coba (pesanan, rute, pengeluaran, kasbon, rekonsiliasi) di MySQL &
            lokal tanpa menghapus daftar kos & kurir.
          </p>
          {!confirmCleanReset ? (
            <button
              type="button"
              onClick={() => setConfirmCleanReset(true)}
              className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Kosongkan Data Transaksi
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                disabled={resettingClean}
                onClick={async () => {
                  setResettingClean(true);
                  try {
                    await onResetClean();
                    setConfirmCleanReset(false);
                  } finally {
                    setResettingClean(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-bold text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {resettingClean ? 'Membersihkan...' : 'Ya, Bersihkan Sekarang'}
              </button>
              <button
                type="button"
                disabled={resettingClean}
                onClick={() => setConfirmCleanReset(false)}
                className="px-3 py-2 text-xs font-semibold text-ghibli-green border border-ghibli-warmcream rounded-xl hover:bg-ghibli-softcream/60"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
