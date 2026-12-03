import React, { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Pencil,
  PenSquare,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  AlaCarteType,
  Courier,
  Customer,
  DeliveryRoute,
  KosLocation,
  MainMenuType,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../types';
import {
  calculateOrderTotal,
  formatIDR,
  formatShortDateWIB,
  formatTimeWIB,
  getTodayKeyWIB,
  toDateKeyWIB,
} from '../utils/format';

export interface OrderEditPayload {
  customer_name: string;
  phone_number: string;
  kos_name: string;
  room_detail: string;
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
  order_status: OrderStatus;
  courier_id: number;
  custom_price?: number | null;
}

interface PosViewProps {
  locations: KosLocation[];
  customers: Customer[];
  couriers: Courier[];
  orders: Order[];
  routes: DeliveryRoute[];
  onCreateOrder: (payload: Omit<OrderEditPayload, 'order_status'>) => Promise<void>;
  onUpdateOrder: (orderId: number, payload: OrderEditPayload) => Promise<void>;
  onDeleteOrder: (orderId: number) => Promise<void>;
  onAddLocation: (payload: { name: string; lat: number; lng: number }) => Promise<void>;
  onTogglePayment: (orderId: number) => Promise<void>;
  onMarkDelivered: (routeId: number) => Promise<void>;
  onLogUnfulfilled: (payload: {
    customer: string;
    item: string;
    qty: number;
    reason: 'STOK_HABIS' | 'BELUM_PRODUKSI';
    lost_revenue: number;
  }) => Promise<void>;
}

type OrderFilter = 'ALL' | 'ACTIVE' | 'COMPLETED' | 'UNPAID';
type PeriodFilter = 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM_DATE' | 'ALL';

function extractRoomDetail(addressText: string, kosName: string): string {
  const prefix = `${kosName} (`;
  if (addressText.startsWith(prefix) && addressText.endsWith(')')) {
    return addressText.slice(prefix.length, -1);
  }
  return '';
}

export const PosView: React.FC<PosViewProps> = ({
  locations,
  customers,
  couriers,
  orders,
  routes,
  onCreateOrder,
  onUpdateOrder,
  onDeleteOrder,
  onAddLocation,
  onTogglePayment,
  onMarkDelivered,
  onLogUnfulfilled,
}) => {
  const todayKey = getTodayKeyWIB();

  const [custName, setCustName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [selectedKos, setSelectedKos] = useState('');
  const [roomDetail, setRoomDetail] = useState('');
  const [menuType, setMenuType] = useState<MainMenuType>('baput_packet');
  const [mainQty, setMainQty] = useState(1);
  const [alaCarteType, setAlaCarteType] = useState<AlaCarteType>('none');
  const [alaCarteQty, setAlaCarteQty] = useState(0);
  const [addNasi, setAddNasi] = useState(false);
  const [addSaosBaput, setAddSaosBaput] = useState(false);
  const [addSaosGepuk, setAddSaosGepuk] = useState(false);
  const [specialReq, setSpecialReq] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payStatus, setPayStatus] = useState<PaymentStatus>('PAID');
  const [selectedCourierId, setSelectedCourierId] = useState<number>(
    couriers.find((c) => c.status !== 'OFFLINE')?.courier_id || couriers[0]?.courier_id || 1
  );
  const [manualPriceInput, setManualPriceInput] = useState('');

  const [newKosName, setNewKosName] = useState('');
  const [newKosLat, setNewKosLat] = useState('');
  const [newKosLng, setNewKosLng] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [formWarning, setFormWarning] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Table Filters (Default: TODAY)
  const [searchQuery, setSearchQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('TODAY');
  const [customDate, setCustomDate] = useState(todayKey);

  // Edit Order Modal State
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editDraft, setEditDraft] = useState<OrderEditPayload | null>(null);
  const [editWarning, setEditWarning] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Unfulfilled Modal State
  const [showUnfulfilledModal, setShowUnfulfilledModal] = useState(false);
  const [unfulfilledCust, setUnfulfilledCust] = useState('');
  const [unfMenuType, setUnfMenuType] = useState<MainMenuType>('baput_packet');
  const [unfMainQty, setUnfMainQty] = useState(1);
  const [unfAlaType, setUnfAlaType] = useState<AlaCarteType>('none');
  const [unfAlaQty, setUnfAlaQty] = useState(0);
  const [unfAddNasi, setUnfAddNasi] = useState(false);
  const [unfAddSaosBaput, setUnfAddSaosBaput] = useState(false);
  const [unfAddSaosGepuk, setUnfAddSaosGepuk] = useState(false);
  const [unfulfilledReason, setUnfulfilledReason] = useState<'STOK_HABIS' | 'BELUM_PRODUKSI'>(
    'STOK_HABIS'
  );

  const matchedCustomer = useMemo(() => {
    const clean = custName.trim().toLowerCase();
    if (!clean) return null;
    return customers.find((c) => c.customer_name.toLowerCase() === clean) || null;
  }, [custName, customers]);

  const matchedLastOrder = useMemo(() => {
    const clean = custName.trim().toLowerCase();
    if (!clean) return null;
    return orders.find((o) => o.customer_name.toLowerCase() === clean) || null;
  }, [custName, orders]);

  const handleNameChange = (val: string) => {
    setCustName(val);
    const clean = val.trim().toLowerCase();
    if (!clean) return;
    const foundOrder = orders.find((o) => o.customer_name.toLowerCase() === clean);
    const foundCust = customers.find((c) => c.customer_name.toLowerCase() === clean);
    if (foundOrder) {
      setSelectedKos(foundOrder.kos_name);
    }
    if (foundCust && foundCust.phone_number !== '-') {
      setPhoneNumber(foundCust.phone_number);
    }
  };

  const handleDeleteOrder = async (orderId: number, customerName: string) => {
    const confirmed = window.confirm(
      `Yakin ingin menghapus pesanan untuk "${customerName}"?\nData pesanan dan rute pengantaran akan dihapus permanen.`
    );
    if (!confirmed) return;

    setDeletingId(orderId);
    try {
      await onDeleteOrder(orderId);
    } finally {
      setDeletingId(null);
    }
  };

  const autoTotalBill = useMemo(
    () =>
      calculateOrderTotal({
        menuType,
        mainQty,
        alaCarteType,
        alaCarteQty,
        addNasi,
        addSaosBaput,
        addSaosGepuk,
      }),
    [menuType, mainQty, alaCarteType, alaCarteQty, addNasi, addSaosBaput, addSaosGepuk]
  );

  const parsedManualPrice = useMemo(() => {
    const clean = manualPriceInput.trim();
    if (!clean) return null;
    const num = Math.round(Number(clean) || 0);
    return num > 0 ? num : null;
  }, [manualPriceInput]);

  const totalBill = parsedManualPrice !== null ? parsedManualPrice : autoTotalBill;

  const editAutoTotalBill = useMemo(() => {
    if (!editDraft) return 0;
    return calculateOrderTotal({
      menuType: editDraft.menu_type,
      mainQty: editDraft.main_qty,
      alaCarteType: editDraft.ala_carte_type,
      alaCarteQty: editDraft.ala_carte_qty,
      addNasi: editDraft.add_nasi,
      addSaosBaput: editDraft.add_saos_baput,
      addSaosGepuk: editDraft.add_saos_gepuk,
    });
  }, [editDraft]);

  const editTotalBill =
    editDraft?.custom_price && editDraft.custom_price > 0
      ? Math.round(editDraft.custom_price)
      : editAutoTotalBill;

  const unfulfilledEstimatedTotal = useMemo(
    () =>
      calculateOrderTotal({
        menuType: unfMenuType,
        mainQty: unfMainQty,
        alaCarteType: unfAlaType,
        alaCarteQty: unfAlaQty,
        addNasi: unfAddNasi,
        addSaosBaput: unfAddSaosBaput,
        addSaosGepuk: unfAddSaosGepuk,
      }),
    [unfMenuType, unfMainQty, unfAlaType, unfAlaQty, unfAddNasi, unfAddSaosBaput, unfAddSaosGepuk]
  );

  const handleSaveNewLocation = async () => {
    const lat = parseFloat(newKosLat);
    const lng = parseFloat(newKosLng);
    if (!newKosName.trim() || Number.isNaN(lat) || Number.isNaN(lng)) return;
    setSavingLocation(true);
    try {
      await onAddLocation({ name: newKosName.trim(), lat, lng });
      setSelectedKos(newKosName.trim());
      setNewKosName('');
      setNewKosLat('');
      setNewKosLng('');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormWarning(null);
    if (!custName.trim() || !selectedKos || selectedKos === 'NEW_LOCATION') {
      setFormWarning('Pilih kos tujuan yang valid terlebih dahulu.');
      return;
    }

    const effectiveAlaQty = alaCarteType === 'none' ? 0 : alaCarteQty;
    if (mainQty <= 0 && effectiveAlaQty <= 0) {
      setFormWarning('Isi minimal 1 porsi utama atau minimal 1 pcs Ayam Saja.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateOrder({
        customer_name: custName.trim(),
        phone_number: phoneNumber.trim() || '-',
        kos_name: selectedKos,
        room_detail: roomDetail.trim(),
        menu_type: menuType,
        main_qty: mainQty,
        ala_carte_type: alaCarteType,
        ala_carte_qty: effectiveAlaQty,
        add_nasi: addNasi,
        add_saos_baput: addSaosBaput,
        add_saos_gepuk: addSaosGepuk,
        special_req: specialReq.trim(),
        pay_method: payMethod,
        pay_status: payStatus,
        courier_id: selectedCourierId,
        custom_price: parsedManualPrice,
      });

      setCustName('');
      setPhoneNumber('');
      setSelectedKos('');
      setRoomDetail('');
      setMainQty(1);
      setAlaCarteType('none');
      setAlaCarteQty(0);
      setAddNasi(false);
      setAddSaosBaput(false);
      setAddSaosGepuk(false);
      setSpecialReq('');
      setManualPriceInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (order: Order) => {
    const linkedRoute = routes.find((r) => r.order_id === order.order_id);
    const standardPrice = calculateOrderTotal({
      menuType: order.menu_type,
      mainQty: order.main_qty,
      alaCarteType: order.ala_carte_type,
      alaCarteQty: order.ala_carte_qty,
      addNasi: order.add_nasi,
      addSaosBaput: order.add_saos_baput,
      addSaosGepuk: order.add_saos_gepuk,
    });
    setEditingOrder(order);
    setEditWarning(null);
    setEditDraft({
      customer_name: order.customer_name,
      phone_number: order.phone_number === '-' ? '' : order.phone_number,
      kos_name: order.kos_name,
      room_detail: extractRoomDetail(order.address_text, order.kos_name),
      menu_type: order.menu_type,
      main_qty: order.main_qty,
      ala_carte_type: order.ala_carte_type,
      ala_carte_qty: order.ala_carte_qty,
      add_nasi: order.add_nasi,
      add_saos_baput: order.add_saos_baput,
      add_saos_gepuk: order.add_saos_gepuk,
      special_req: order.special_req === '-' ? '' : order.special_req,
      pay_method: order.pay_method,
      pay_status: order.pay_status,
      order_status: order.order_status,
      courier_id: linkedRoute?.courier_id || couriers[0]?.courier_id || 1,
      custom_price: order.total_price !== standardPrice ? order.total_price : null,
    });
  };

  const closeEditModal = () => {
    setEditingOrder(null);
    setEditDraft(null);
    setEditWarning(null);
  };

  const handleSaveEditOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || !editDraft) return;
    setEditWarning(null);

    if (!editDraft.customer_name.trim() || !editDraft.kos_name.trim()) {
      setEditWarning('Nama pemesan dan kos tujuan wajib diisi.');
      return;
    }

    const effectiveAlaQty =
      editDraft.ala_carte_type === 'none' ? 0 : editDraft.ala_carte_qty;
    if (editDraft.main_qty <= 0 && effectiveAlaQty <= 0) {
      setEditWarning('Isi minimal 1 porsi utama atau minimal 1 pcs Ayam Saja.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateOrder(editingOrder.order_id, {
        ...editDraft,
        customer_name: editDraft.customer_name.trim(),
        phone_number: editDraft.phone_number.trim() || '-',
        ala_carte_qty: effectiveAlaQty,
        special_req: editDraft.special_req.trim() || '-',
      });
      closeEditModal();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSubmitUnfulfilled = async (e: React.FormEvent) => {
    e.preventDefault();
    const effAlaQty = unfAlaType === 'none' ? 0 : unfAlaQty;
    if (!unfulfilledCust.trim() || (unfMainQty <= 0 && effAlaQty <= 0)) return;

    const parts: string[] = [];
    if (unfMainQty > 0) {
      parts.push(
        unfMenuType === 'baput_packet'
          ? `Nasi Daun Jeruk + Ayam Baput (${unfMainQty}x)`
          : `Nasi Biasa + Ayam Gepuk (${unfMainQty}x)`
      );
    }
    if (unfAlaType !== 'none' && effAlaQty > 0) {
      parts.push(
        unfAlaType === 'baput' ? `Ayam Baput Saja (${effAlaQty}x)` : `Ayam Gepuk Saja (${effAlaQty}x)`
      );
    }
    if (unfAddNasi) parts.push('+Nasi');
    if (unfAddSaosBaput) parts.push('+Saos Baput');
    if (unfAddSaosGepuk) parts.push('+Saos Gepuk');

    await onLogUnfulfilled({
      customer: unfulfilledCust.trim(),
      item: parts.join(', '),
      qty: unfMainQty + effAlaQty,
      reason: unfulfilledReason,
      lost_revenue: unfulfilledEstimatedTotal,
    });
    setShowUnfulfilledModal(false);
    setUnfulfilledCust('');
    setUnfMainQty(1);
    setUnfAlaType('none');
    setUnfAlaQty(0);
    setUnfAddNasi(false);
    setUnfAddSaosBaput(false);
    setUnfAddSaosGepuk(false);
  };

  const periodFilteredOrders = useMemo(() => {
    const todayDate = new Date(`${todayKey}T12:00:00+07:00`);
    const weekAgo = new Date(todayDate);
    weekAgo.setDate(weekAgo.getDate() - 6);
    const weekAgoKey = getTodayKeyWIB(weekAgo);
    const monthPrefix = todayKey.slice(0, 7);

    return orders.filter((o) => {
      const orderDayKey = toDateKeyWIB(o.order_date);
      if (periodFilter === 'TODAY') return orderDayKey === todayKey;
      if (periodFilter === 'WEEK') return orderDayKey >= weekAgoKey && orderDayKey <= todayKey;
      if (periodFilter === 'MONTH') return orderDayKey.startsWith(monthPrefix);
      if (periodFilter === 'CUSTOM_DATE') return orderDayKey === customDate;
      return true;
    });
  }, [orders, periodFilter, customDate, todayKey]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodFilteredOrders.filter((o) => {
      const route = routes.find((r) => r.order_id === o.order_id);
      const isDelivered = route?.delivery_status === 'DELIVERED' || o.order_status === 'COMPLETED';
      if (orderFilter === 'ACTIVE' && (isDelivered || o.order_status === 'CANCELLED')) return false;
      if (orderFilter === 'COMPLETED' && !isDelivered) return false;
      if (orderFilter === 'UNPAID' && (o.pay_status !== 'UNPAID' || o.order_status === 'CANCELLED'))
        return false;

      if (!q) return true;
      return (
        o.customer_name.toLowerCase().includes(q) ||
        o.phone_number.toLowerCase().includes(q) ||
        o.address_text.toLowerCase().includes(q) ||
        o.items_summary.toLowerCase().includes(q)
      );
    });
  }, [periodFilteredOrders, routes, orderFilter, searchQuery]);

  const todayOrderCount = useMemo(
    () => orders.filter((o) => toDateKeyWIB(o.order_date) === todayKey).length,
    [orders, todayKey]
  );

  return (
    <div className="space-y-6">
      {/* Order Form Card */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <PenSquare className="w-5 h-5 text-ghibli-accent shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-ghibli-green leading-snug">
                Input Pesanan Baru
              </h2>
              <p className="text-xs text-ghibli-lightgreen">
                Bisa pesan paket utama, Ayam Saja tanpa nasi, atau porsi utama + extra ayam
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-ghibli-green tabular-nums">
            {todayOrderCount} pesanan hari ini
          </span>
        </div>

        <form onSubmit={handleSubmitOrder} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Nama Pemesan
              </label>
              <input
                type="text"
                required
                value={custName}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Misal: Ewi"
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl focus:outline-none focus:border-ghibli-green bg-ghibli-cream text-sm"
              />
              {matchedLastOrder && (
                <p className="text-xs text-ghibli-accent font-medium mt-1">
                  Pelanggan lama · Terakhir pesan di {matchedLastOrder.kos_name}
                </p>
              )}
              {!matchedLastOrder && matchedCustomer && (
                <p className="text-xs text-ghibli-accent font-medium mt-1">
                  Alamat tersimpan: {matchedCustomer.address_text}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                No. WhatsApp / HP
              </label>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl focus:outline-none focus:border-ghibli-green bg-ghibli-cream text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Tujuan Kos (Balun Ijuk)
              </label>
              <select
                required
                value={selectedKos}
                onChange={(e) => setSelectedKos(e.target.value)}
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl focus:outline-none focus:border-ghibli-green bg-ghibli-cream text-sm font-medium"
              >
                <option value="">-- Pilih Kos Tujuan --</option>
                {locations
                  .slice()
                  .sort((a, b) => a.distanceFromKitchenMeters - b.distanceFromKitchenMeters)
                  .map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.name} (~{loc.distanceFromKitchenMeters.toLocaleString('id-ID')}m)
                    </option>
                  ))}
                <option value="NEW_LOCATION">+ Tambah Titik Kos Baru...</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                No. Kamar / Detail
              </label>
              <input
                type="text"
                value={roomDetail}
                onChange={(e) => setRoomDetail(e.target.value)}
                placeholder="Kosongkan jika ambil di depan"
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl focus:outline-none focus:border-ghibli-green bg-ghibli-cream text-sm"
              />
            </div>
          </div>

          {selectedKos === 'NEW_LOCATION' && (
            <div className="bg-ghibli-softgreen/70 p-4 rounded-xl border border-ghibli-lightgreen/40 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ghibli-green flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-ghibli-accent" />
                  Input Nama Kos & Koordinat GPS Baru
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedKos('')}
                  className="text-xs text-ghibli-green hover:underline"
                >
                  Batal
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={newKosName}
                  onChange={(e) => setNewKosName(e.target.value)}
                  placeholder="Nama Kos Baru"
                  className="h-10 px-3 border border-ghibli-warmcream rounded-lg text-xs bg-white"
                />
                <input
                  type="text"
                  value={newKosLat}
                  onChange={(e) => setNewKosLat(e.target.value)}
                  placeholder="Latitude (contoh: -2.0640)"
                  className="h-10 px-3 border border-ghibli-warmcream rounded-lg text-xs bg-white font-mono"
                />
                <input
                  type="text"
                  value={newKosLng}
                  onChange={(e) => setNewKosLng(e.target.value)}
                  placeholder="Longitude (contoh: 106.0760)"
                  className="h-10 px-3 border border-ghibli-warmcream rounded-lg text-xs bg-white font-mono"
                />
              </div>
              <button
                type="button"
                disabled={savingLocation}
                onClick={handleSaveNewLocation}
                className="px-4 py-2 bg-ghibli-green text-white font-semibold text-xs rounded-lg hover:bg-ghibli-dark transition-colors disabled:opacity-50"
              >
                {savingLocation ? 'Menyimpan...' : 'Simpan Titik Kos ke Peta GIS'}
              </button>
            </div>
          )}

          {/* Paket Menu Utama */}
          <div className="border-t border-ghibli-softcream pt-4">
            <span className="block text-xs font-semibold text-ghibli-green mb-2.5">
              Paket Menu Utama (Kosongkan jumlah porsi jadi 0 jika hanya beli Ayam Saja)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`border p-3.5 rounded-xl flex items-center gap-3 cursor-pointer transition-colors ${
                  menuType === 'baput_packet' && mainQty > 0
                    ? 'border-ghibli-green bg-ghibli-softgreen/60'
                    : 'border-ghibli-warmcream hover:bg-ghibli-softcream/40'
                }`}
              >
                <input
                  type="radio"
                  name="mainMenu"
                  checked={menuType === 'baput_packet'}
                  onChange={() => {
                    setMenuType('baput_packet');
                    if (mainQty === 0) setMainQty(1);
                  }}
                  className="accent-[#4A6B53] w-4 h-4"
                />
                <div className="text-sm">
                  <p className="font-bold text-ghibli-dark">Nasi Daun Jeruk + Ayam Baput</p>
                  <p className="text-xs font-semibold text-ghibli-green tabular-nums">
                    Rp 13.000 / porsi
                  </p>
                </div>
              </label>

              <label
                className={`border p-3.5 rounded-xl flex items-center gap-3 cursor-pointer transition-colors ${
                  menuType === 'gepuk_packet' && mainQty > 0
                    ? 'border-ghibli-green bg-ghibli-softgreen/60'
                    : 'border-ghibli-warmcream hover:bg-ghibli-softcream/40'
                }`}
              >
                <input
                  type="radio"
                  name="mainMenu"
                  checked={menuType === 'gepuk_packet'}
                  onChange={() => {
                    setMenuType('gepuk_packet');
                    if (mainQty === 0) setMainQty(1);
                  }}
                  className="accent-[#4A6B53] w-4 h-4"
                />
                <div className="text-sm">
                  <p className="font-bold text-ghibli-dark">
                    Nasi Biasa + Ayam Gepuk (Isi 2 jika kecil)
                  </p>
                  <p className="text-xs font-semibold text-ghibli-green tabular-nums">
                    Rp 15.000 / porsi
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Quantity & Add-ons */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start border-t border-ghibli-softcream pt-4">
            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Porsi Utama (0 = tanpa nasi)
              </label>
              <input
                type="number"
                min={0}
                value={mainQty}
                onChange={(e) => setMainQty(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-11 px-3 border border-ghibli-warmcream rounded-xl focus:outline-none focus:border-ghibli-green bg-ghibli-cream text-sm font-bold text-center tabular-nums"
              />
            </div>

            <div className="md:col-span-5 min-w-0">
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Ayam Saja / Extra Ayam
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={alaCarteType}
                  onChange={(e) => {
                    const next = e.target.value as AlaCarteType;
                    setAlaCarteType(next);
                    if (next !== 'none' && alaCarteQty === 0) setAlaCarteQty(1);
                    if (next === 'none') setAlaCarteQty(0);
                  }}
                  className="flex-1 min-w-0 h-11 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream truncate"
                >
                  <option value="none">Tanpa Tambahan</option>
                  <option value="baput">Ayam Baput Saja (Rp 10rb/pc)</option>
                  <option value="gepuk">Ayam Gepuk Saja (Rp 12rb/pc)</option>
                </select>

                <input
                  type="number"
                  min={0}
                  disabled={alaCarteType === 'none'}
                  value={alaCarteQty}
                  onChange={(e) => setAlaCarteQty(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Pcs"
                  className="w-16 shrink-0 h-11 px-2 border border-ghibli-warmcream rounded-xl text-xs text-center bg-ghibli-cream tabular-nums disabled:opacity-50"
                />
              </div>
            </div>

            <div className="md:col-span-4">
              <span className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Ekstra / Add-ons
              </span>
              <div className="space-y-1.5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addNasi}
                    onChange={(e) => setAddNasi(e.target.checked)}
                    className="accent-[#4A6B53] w-4 h-4 rounded"
                  />
                  <span>Tambah Nasi (+Rp 3.000)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addSaosBaput}
                    onChange={(e) => setAddSaosBaput(e.target.checked)}
                    className="accent-[#4A6B53] w-4 h-4 rounded"
                  />
                  <span>Double Saos Baput (+Rp 1.000)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addSaosGepuk}
                    onChange={(e) => setAddSaosGepuk(e.target.checked)}
                    className="accent-[#4A6B53] w-4 h-4 rounded"
                  />
                  <span>Double Saos Gepuk (+Rp 3.000)</span>
                </label>
              </div>
            </div>
          </div>

          {/* Catatan, Pembayaran, & Kurir */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-ghibli-softcream pt-4">
            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Catatan Ayam / Sambal
              </label>
              <input
                type="text"
                value={specialReq}
                onChange={(e) => setSpecialReq(e.target.value)}
                placeholder="Dada / Paha / Sambal pisah"
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Metode Bayar
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
              >
                <option value="CASH">Cash / Tunai</option>
                <option value="QRIS">QRIS / Digital</option>
                <option value="TRANSFER">Transfer Bank</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ghibli-accent mb-1.5">
                Status Pembayaran
              </label>
              <select
                value={payStatus}
                onChange={(e) => setPayStatus(e.target.value as PaymentStatus)}
                className="w-full h-11 px-3.5 border border-ghibli-accent/50 rounded-xl text-xs bg-ghibli-cream font-semibold text-ghibli-dark"
              >
                <option value="PAID">LUNAS (Sudah Dibayar)</option>
                <option value="UNPAID">BELUM BAYAR (Kasbon/COD)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ghibli-green mb-1.5">
                Kurir Pengantar
              </label>
              <select
                value={selectedCourierId}
                onChange={(e) => setSelectedCourierId(Number(e.target.value))}
                className="w-full h-11 px-3.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-medium"
              >
                {couriers.map((c) => (
                  <option key={c.courier_id} value={c.courier_id}>
                    {c.courier_name} ({c.vehicle_number})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {formWarning && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {formWarning}
            </p>
          )}

          {/* Total, Harga Manual / Request (15k/20k), & Submit Bar */}
          <div className="bg-ghibli-softcream/60 px-3.5 py-3 rounded-xl border border-ghibli-warmcream">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-1">
              <div className="min-w-0">
                <span className="text-[15px] text-ghibli-green font-semibold block leading-tight">
                  Total Tagihan Pesanan{' '}
                  {parsedManualPrice !== null && (
                    <span className="text-ghibli-accent font-bold text-[10px]">
                      (Std: {formatIDR(autoTotalBill)})
                    </span>
                  )}
                </span>
                <span className="text-lg font-bold text-ghibli-green tabular-nums font-mono leading-tight">
                  {formatIDR(totalBill)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <div className="flex items-center gap-1 bg-white border border-ghibli-warmcream rounded-lg px-2 h-9">
                  <span className="text-[10px] font-semibold text-ghibli-green whitespace-nowrap">
                    Manual Rp
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={manualPriceInput}
                    onChange={(e) => setManualPriceInput(e.target.value)}
                    placeholder="Request"
                    aria-label="Harga manual pesanan"
                    className="w-20 text-[11px] font-bold font-mono tabular-nums text-ghibli-dark focus:outline-none bg-transparent"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setManualPriceInput('15000')}
                  className={`px-2 h-9 text-[11px] font-bold rounded-lg border transition-colors ${
                    parsedManualPrice === 15000
                      ? 'bg-ghibli-accent text-white border-ghibli-accent'
                      : 'bg-white text-ghibli-green border-ghibli-warmcream hover:bg-ghibli-softgreen'
                  }`}
                >
                  15rb
                </button>
                <button
                  type="button"
                  onClick={() => setManualPriceInput('20000')}
                  className={`px-2 h-9 text-[11px] font-bold rounded-lg border transition-colors ${
                    parsedManualPrice === 20000
                      ? 'bg-ghibli-accent text-white border-ghibli-accent'
                      : 'bg-white text-ghibli-green border-ghibli-warmcream hover:bg-ghibli-softgreen'
                  }`}
                >
                  20rb
                </button> 
                {parsedManualPrice !== null && (
                  <button
                    type="button"
                    onClick={() => setManualPriceInput('')}
                    className="px-2 h-9 text-[11px] font-semibold rounded-lg border border-ghibli-warmcream bg-white text-ghibli-lightgreen hover:text-ghibli-dark"
                  >
                    Auto
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowUnfulfilledModal(true)}
                  className="px-3 h-9 bg-amber-50 text-amber-900 text-[11px] font-semibold rounded-lg border border-amber-300 hover:bg-amber-100 transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Catat Stok Habis
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 h-9 bg-ghibli-green text-white font-semibold text-xs rounded-lg hover:bg-ghibli-dark transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submitting ? 'Menyimpan...' : 'Simpan Pesanan'}
                </button>
              </div>
            </div>
          </div>
        </form>
      </section>

      {/* Orders Table Section */}
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-ghibli-green">
                Daftar Pesanan & Status Pengantaran
              </h3>
              <span className="text-xs font-bold text-ghibli-accent tabular-nums">
                {filteredOrders.length} pesanan
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-ghibli-softcream/70 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'TODAY', label: 'Hari Ini' },
                  { id: 'WEEK', label: 'Minggu Ini' },
                  { id: 'MONTH', label: 'Bulan Ini' },
                  { id: 'CUSTOM_DATE', label: 'Tanggal' },
                  { id: 'ALL', label: 'Semua' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodFilter(p.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    periodFilter === p.id
                      ? 'bg-ghibli-green text-white'
                      : 'text-ghibli-green hover:bg-white/70'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {periodFilter === 'CUSTOM_DATE' && (
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <Calendar className="w-4 h-4 text-ghibli-green shrink-0" />
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="h-9 px-2.5 text-xs border border-ghibli-warmcream rounded-lg bg-ghibli-cream flex-1 sm:flex-none"
                />
              </div>
            )}
          </div>
        </div>

        {/* Search & Status Filter Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-ghibli-lightgreen absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, no HP, kos, menu..."
              className="w-full h-10 pl-9 pr-3 text-xs border border-ghibli-warmcream rounded-lg bg-ghibli-cream focus:outline-none focus:border-ghibli-green"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-ghibli-softcream/70 rounded-lg overflow-x-auto max-w-full self-start sm:self-auto">
            {(
              [
                { id: 'ALL', label: 'Semua Status' },
                { id: 'ACTIVE', label: 'Aktif' },
                { id: 'COMPLETED', label: 'Selesai' },
                { id: 'UNPAID', label: 'Belum Bayar' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOrderFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  orderFilter === tab.id
                    ? 'bg-ghibli-green text-white'
                    : 'text-ghibli-green hover:bg-white/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden space-y-3">
          {filteredOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-ghibli-lightgreen border border-ghibli-warmcream rounded-xl">
              Tidak ada pesanan pada periode atau filter yang dipilih.
            </div>
          ) : (
            filteredOrders.map((order) => {
              const route = routes.find((r) => r.order_id === order.order_id);
              const isPaid = order.pay_status === 'PAID';
              const isCancelled = order.order_status === 'CANCELLED';
              const isDelivered =
                route?.delivery_status === 'DELIVERED' || order.order_status === 'COMPLETED';
              const orderDateKey = toDateKeyWIB(order.order_date);

              return (
                <div
                  key={order.order_id}
                  className={`p-4 rounded-xl border border-ghibli-warmcream bg-ghibli-cream/50 space-y-2.5 text-xs ${
                    isCancelled ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-ghibli-dark">{order.customer_name}</div>
                      <div className="text-ghibli-lightgreen tabular-nums">{order.phone_number}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-sm text-ghibli-green font-mono tabular-nums">
                        {formatIDR(order.total_price)}
                      </div>
                      <div className="text-[11px] text-ghibli-lightgreen font-mono tabular-nums">
                        {formatTimeWIB(order.order_date)}
                        {periodFilter !== 'TODAY' ? ` · ${formatShortDateWIB(orderDateKey)}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="text-ghibli-dark">
                    <span className="font-semibold">{order.address_text}</span>
                    <span className="text-ghibli-lightgreen"> · </span>
                    <span>{order.items_summary}</span>
                  </div>

                  {order.special_req !== '-' && (
                    <div className="text-[11px] text-ghibli-accent">
                      Catatan: {order.special_req}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ghibli-warmcream">
                    <div>
                      {isPaid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          LUNAS · {order.pay_method}
                        </span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                            <Clock className="w-3.5 h-3.5" />
                            BELUM BAYAR ({order.pay_method})
                          </span>
                          <button
                            type="button"
                            onClick={() => onTogglePayment(order.order_id)}
                            className="px-2.5 py-1 bg-ghibli-green text-white text-[11px] font-semibold rounded"
                          >
                            Lunas
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-ghibli-warmcream text-ghibli-green font-semibold rounded-lg hover:bg-ghibli-softgreen"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>

                      <button
                        type="button"
                        disabled={deletingId === order.order_id}
                        onClick={() => handleDeleteOrder(order.order_id, order.customer_name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-red-200 text-red-600 font-semibold rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50"
                        title="Hapus pesanan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingId === order.order_id ? '...' : 'Hapus'}
                      </button>

                      {isCancelled ? (
                        <span className="text-red-700 font-semibold">Dibatalkan</span>
                      ) : isDelivered ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Selesai Diantar
                        </span>
                      ) : route ? (
                        <button
                          type="button"
                          onClick={() => onMarkDelivered(route.route_id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-ghibli-accent text-white font-semibold rounded-lg"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          #{route.route_sequence} · Selesaikan
                        </button>
                      ) : (
                        <span className="text-ghibli-lightgreen">{order.order_status}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop & Tablet Table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-ghibli-dark">
            <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream">
              <tr>
                <th className="py-3 px-3">Waktu</th>
                <th className="py-3 px-3">Pemesan</th>
                <th className="py-3 px-3">Tujuan Kos</th>
                <th className="py-3 px-3">Menu & Catatan</th>
                <th className="py-3 px-3">Pembayaran</th>
                <th className="py-3 px-3 text-center">Status Rute GIS</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ghibli-softcream">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-ghibli-lightgreen">
                    Tidak ada pesanan pada periode atau filter yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const route = routes.find((r) => r.order_id === order.order_id);
                  const isPaid = order.pay_status === 'PAID';
                  const isCancelled = order.order_status === 'CANCELLED';
                  const isDelivered =
                    route?.delivery_status === 'DELIVERED' || order.order_status === 'COMPLETED';
                  const orderDateKey = toDateKeyWIB(order.order_date);

                  return (
                    <tr
                      key={order.order_id}
                      className={`hover:bg-ghibli-cream/60 transition-colors ${
                        isCancelled ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="py-3 px-3 tabular-nums font-mono text-ghibli-green">
                        <div>{formatTimeWIB(order.order_date)}</div>
                        {periodFilter !== 'TODAY' && (
                          <div className="text-[11px] text-ghibli-lightgreen font-sans">
                            {formatShortDateWIB(orderDateKey)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-ghibli-dark">{order.customer_name}</div>
                        <div className="text-[11px] text-ghibli-lightgreen tabular-nums">
                          {order.phone_number}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-medium">
                        <div>{order.address_text}</div>
                        {route && (
                          <div className="text-[11px] text-ghibli-lightgreen">
                            Kurir: {route.courier_name}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div>{order.items_summary}</div>
                        {order.special_req !== '-' && (
                          <div className="text-[11px] text-ghibli-accent mt-0.5">
                            Catatan: {order.special_req}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold whitespace-nowrap">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              LUNAS · {order.pay_method}
                            </span>
                          ) : (
                            <>
                              <span className="inline-flex items-center gap-1 text-amber-800 font-semibold whitespace-nowrap">
                                <Clock className="w-3.5 h-3.5" />
                                BELUM BAYAR ({order.pay_method})
                              </span>
                              <button
                                type="button"
                                onClick={() => onTogglePayment(order.order_id)}
                                className="px-2 py-1 bg-ghibli-green text-white text-[11px] font-semibold rounded hover:bg-ghibli-dark whitespace-nowrap"
                              >
                                Tandai Lunas
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isCancelled ? (
                          <span className="text-red-700 font-semibold">Dibatalkan</span>
                        ) : isDelivered ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Selesai Diantar
                          </span>
                        ) : route ? (
                          <button
                            type="button"
                            onClick={() => onMarkDelivered(route.route_id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-ghibli-accent text-white font-semibold rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            Urutan #{route.route_sequence} · Selesaikan
                          </button>
                        ) : (
                          <span className="text-ghibli-lightgreen">{order.order_status}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ghibli-green tabular-nums font-mono whitespace-nowrap">
                        {formatIDR(order.total_price)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-ghibli-warmcream bg-white text-ghibli-green font-semibold hover:bg-ghibli-softgreen whitespace-nowrap transition-colors"
                            title="Edit pesanan, rute kos, kurir, atau metode bayar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={deletingId === order.order_id}
                            onClick={() => handleDeleteOrder(order.order_id, order.customer_name)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-red-200 text-red-600 font-semibold rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap disabled:opacity-50"
                            title="Hapus pesanan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {deletingId === order.order_id ? '...' : 'Hapus'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Order Modal */}
      {editingOrder && editDraft && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-ghibli-warmcream rounded-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-ghibli-softcream pb-3">
              <div>
                <h3 className="text-base font-bold text-ghibli-green">
                  Edit Pesanan · {editingOrder.customer_name}
                </h3>
                <p className="text-xs text-ghibli-lightgreen">
                  Ubah item pesanan, tambah ayam/nasi, ganti kos tujuan, kurir, atau metode bayar
                  (Cash / QRIS / Transfer)
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                className="p-1.5 text-ghibli-lightgreen hover:text-ghibli-dark"
                aria-label="Tutup edit pesanan"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditOrder} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Nama Pemesan
                  </label>
                  <input
                    type="text"
                    required
                    value={editDraft.customer_name}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, customer_name: e.target.value })
                    }
                    className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    No. HP / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={editDraft.phone_number}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, phone_number: e.target.value })
                    }
                    placeholder="0812xxxxxxxx"
                    className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Tujuan Kos (Otomatis Update Rute GIS)
                  </label>
                  <select
                    required
                    value={editDraft.kos_name}
                    onChange={(e) => setEditDraft({ ...editDraft, kos_name: e.target.value })}
                    className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-medium"
                  >
                    {locations
                      .slice()
                      .sort((a, b) => a.distanceFromKitchenMeters - b.distanceFromKitchenMeters)
                      .map((loc) => (
                        <option key={loc.id} value={loc.name}>
                          {loc.name} (~{loc.distanceFromKitchenMeters.toLocaleString('id-ID')}m)
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Detail Kamar / Titik Antar
                  </label>
                  <input
                    type="text"
                    value={editDraft.room_detail}
                    onChange={(e) => setEditDraft({ ...editDraft, room_detail: e.target.value })}
                    placeholder="Kamar 04 / depan gerbang"
                    className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-ghibli-softcream">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Paket Menu Utama
                  </label>
                  <select
                    value={editDraft.menu_type}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        menu_type: e.target.value as MainMenuType,
                      })
                    }
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                  >
                    <option value="baput_packet">Nasi Daun Jeruk + Ayam Baput (Rp 13rb)</option>
                    <option value="gepuk_packet">Nasi Biasa + Ayam Gepuk (Rp 15rb)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Jumlah Porsi Utama (0 jika Ayam Saja)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editDraft.main_qty}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        main_qty: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Ayam Saja / Extra Ayam
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={editDraft.ala_carte_type}
                      onChange={(e) => {
                        const val = e.target.value as AlaCarteType;
                        setEditDraft({
                          ...editDraft,
                          ala_carte_type: val,
                          ala_carte_qty:
                            val === 'none'
                              ? 0
                              : editDraft.ala_carte_qty === 0
                                ? 1
                                : editDraft.ala_carte_qty,
                        });
                      }}
                      className="flex-1 h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                    >
                      <option value="none">Tanpa Tambahan</option>
                      <option value="baput">Ayam Baput Saja (Rp 10rb)</option>
                      <option value="gepuk">Ayam Gepuk Saja (Rp 12rb)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      disabled={editDraft.ala_carte_type === 'none'}
                      value={editDraft.ala_carte_qty}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          ala_carte_qty: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-16 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream tabular-nums disabled:opacity-50"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-ghibli-green mb-1.5">
                    Ekstra / Add-ons
                  </span>
                  <div className="flex flex-wrap gap-3 text-xs pt-1">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editDraft.add_nasi}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, add_nasi: e.target.checked })
                        }
                        className="accent-[#4A6B53] w-4 h-4 rounded"
                      />
                      <span>+Nasi (3rb)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editDraft.add_saos_baput}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, add_saos_baput: e.target.checked })
                        }
                        className="accent-[#4A6B53] w-4 h-4 rounded"
                      />
                      <span>+Saos Baput (1rb)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editDraft.add_saos_gepuk}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, add_saos_gepuk: e.target.checked })
                        }
                        className="accent-[#4A6B53] w-4 h-4 rounded"
                      />
                      <span>+Saos Gepuk (3rb)</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-ghibli-softcream">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Metode Bayar
                  </label>
                  <select
                    value={editDraft.pay_method}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        pay_method: e.target.value as PaymentMethod,
                      })
                    }
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-semibold"
                  >
                    <option value="CASH">Cash / Tunai</option>
                    <option value="QRIS">QRIS / Digital</option>
                    <option value="TRANSFER">Transfer Bank</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Status Bayar
                  </label>
                  <select
                    value={editDraft.pay_status}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        pay_status: e.target.value as PaymentStatus,
                      })
                    }
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream font-semibold"
                  >
                    <option value="PAID">LUNAS</option>
                    <option value="UNPAID">BELUM BAYAR (Kasbon)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Kurir Pengantar
                  </label>
                  <select
                    value={editDraft.courier_id}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        courier_id: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                  >
                    {couriers.map((c) => (
                      <option key={c.courier_id} value={c.courier_id}>
                        {c.courier_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Status Pesanan
                  </label>
                  <select
                    value={editDraft.order_status}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        order_status: e.target.value as OrderStatus,
                      })
                    }
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                  >
                    <option value="PENDING">PENDING</option>
                    <option value="PROCESSING">PROCESSING</option>
                    <option value="SHIPPED">SHIPPED (Diantar)</option>
                    <option value="COMPLETED">COMPLETED (Selesai)</option>
                    <option value="CANCELLED">CANCELLED (Batal)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1">
                  Catatan Khusus (Potongan / Sambal)
                </label>
                <input
                  type="text"
                  value={editDraft.special_req}
                  onChange={(e) => setEditDraft({ ...editDraft, special_req: e.target.value })}
                  placeholder="Dada / Paha / Sambal pisah"
                  className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                />
              </div>

              {editWarning && (
                <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {editWarning}
                </p>
              )}

              <div className="bg-ghibli-softcream/60 p-3.5 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ghibli-green">
                    Harga Manual / Request (Opsional)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1 bg-white border border-ghibli-warmcream rounded-lg px-2 h-8">
                      <span className="text-[11px] font-semibold text-ghibli-green">Rp</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={editDraft.custom_price ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const num = Math.round(Number(raw) || 0);
                          setEditDraft({
                            ...editDraft,
                            custom_price: raw === '' || num <= 0 ? null : num,
                          });
                        }}
                        placeholder="Otomatis"
                        aria-label="Edit harga manual pesanan"
                        className="w-24 text-xs font-bold font-mono tabular-nums bg-transparent focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditDraft({ ...editDraft, custom_price: 15000 })}
                      className={`px-2 h-8 text-xs font-bold rounded-lg border ${
                        editDraft.custom_price === 15000
                          ? 'bg-ghibli-accent text-white border-ghibli-accent'
                          : 'bg-white text-ghibli-green border-ghibli-warmcream'
                      }`}
                    >
                      15rb
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditDraft({ ...editDraft, custom_price: 20000 })}
                      className={`px-2 h-8 text-xs font-bold rounded-lg border ${
                        editDraft.custom_price === 20000
                          ? 'bg-ghibli-accent text-white border-ghibli-accent'
                          : 'bg-white text-ghibli-green border-ghibli-warmcream'
                      }`}
                    >
                      20rb
                    </button>
                    {editDraft.custom_price && (
                      <button
                        type="button"
                        onClick={() => setEditDraft({ ...editDraft, custom_price: null })}
                        className="px-2 h-8 text-xs font-semibold rounded-lg border border-ghibli-warmcream bg-white text-ghibli-lightgreen"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-ghibli-warmcream/70">
                  <div>
                    <span className="text-[11px] text-ghibli-lightgreen block">
                      Total Sebelumnya: {formatIDR(editingOrder.total_price)}
                    </span>
                    <span className="text-base font-bold text-ghibli-green font-mono tabular-nums">
                      Total Baru: {formatIDR(editTotalBill)}
                      {editDraft.custom_price ? ' (Manual)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={closeEditModal}
                      className="px-4 py-2 text-xs font-semibold text-ghibli-green border border-ghibli-warmcream rounded-xl bg-white"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="px-4 py-2 text-xs font-semibold bg-ghibli-green text-white rounded-xl hover:bg-ghibli-dark flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unfulfilled Order Modal */}
      {showUnfulfilledModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-ghibli-warmcream rounded-2xl max-w-lg w-full p-5 space-y-4 my-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ghibli-green">
                Catat Permintaan Gagal (Stok Habis / Belum Produksi)
              </h3>
              <button
                type="button"
                onClick={() => setShowUnfulfilledModal(false)}
                className="p-1 text-ghibli-lightgreen hover:text-ghibli-dark"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitUnfulfilled} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1">
                  Nama Pemesan / Kos
                </label>
                <input
                  type="text"
                  required
                  value={unfulfilledCust}
                  onChange={(e) => setUnfulfilledCust(e.target.value)}
                  placeholder="Contoh: Dina (Kos Galeyo)"
                  className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Paket Utama
                  </label>
                  <select
                    value={unfMenuType}
                    onChange={(e) => setUnfMenuType(e.target.value as MainMenuType)}
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                  >
                    <option value="baput_packet">Nasi Daun Jeruk + Ayam Baput (Rp 13rb)</option>
                    <option value="gepuk_packet">Nasi Biasa + Ayam Gepuk (Rp 15rb)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Jumlah Porsi Utama (0 jika Ayam Saja)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={unfMainQty}
                    onChange={(e) => setUnfMainQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Ayam Saja
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={unfAlaType}
                      onChange={(e) => {
                        const val = e.target.value as AlaCarteType;
                        setUnfAlaType(val);
                        if (val !== 'none' && unfAlaQty === 0) setUnfAlaQty(1);
                        if (val === 'none') setUnfAlaQty(0);
                      }}
                      className="flex-1 h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                    >
                      <option value="none">Tanpa Tambahan</option>
                      <option value="baput">Ayam Baput Saja (10rb)</option>
                      <option value="gepuk">Ayam Gepuk Saja (12rb)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      disabled={unfAlaType === 'none'}
                      value={unfAlaQty}
                      onChange={(e) => setUnfAlaQty(Math.max(0, Number(e.target.value) || 0))}
                      className="w-16 h-10 px-2 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream tabular-nums disabled:opacity-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ghibli-green mb-1">
                    Alasan Tidak Terpenuhi
                  </label>
                  <select
                    value={unfulfilledReason}
                    onChange={(e) =>
                      setUnfulfilledReason(e.target.value as 'STOK_HABIS' | 'BELUM_PRODUKSI')
                    }
                    className="w-full h-10 px-2.5 border border-ghibli-warmcream rounded-xl text-xs bg-ghibli-cream"
                  >
                    <option value="STOK_HABIS">Kehabisan Stok Bahan / Ayam</option>
                    <option value="BELUM_PRODUKSI">Belum Diproduksi</option>
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-ghibli-green mb-1.5">
                  Ekstra / Add-ons
                </span>
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unfAddNasi}
                      onChange={(e) => setUnfAddNasi(e.target.checked)}
                      className="accent-[#4A6B53] w-4 h-4 rounded"
                    />
                    <span>+Nasi (3rb)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unfAddSaosBaput}
                      onChange={(e) => setUnfAddSaosBaput(e.target.checked)}
                      className="accent-[#4A6B53] w-4 h-4 rounded"
                    />
                    <span>+Saos Baput (1rb)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unfAddSaosGepuk}
                      onChange={(e) => setUnfAddSaosGepuk(e.target.checked)}
                      className="accent-[#4A6B53] w-4 h-4 rounded"
                    />
                    <span>+Saos Gepuk (3rb)</span>
                  </label>
                </div>
              </div>

              <div className="bg-ghibli-softcream/60 p-3 rounded-xl flex items-center justify-between text-xs">
                <span className="font-semibold text-ghibli-green">Estimasi Potensi Omset:</span>
                <span className="text-base font-bold text-ghibli-accent font-mono tabular-nums">
                  {formatIDR(unfulfilledEstimatedTotal)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowUnfulfilledModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-ghibli-green border border-ghibli-warmcream rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-ghibli-accent text-white rounded-xl hover:opacity-90 flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Simpan Catatan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};