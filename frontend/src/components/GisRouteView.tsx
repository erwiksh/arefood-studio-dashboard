import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Bike,
  CheckCircle2,
  Navigation,
  Plus,
  Route as RouteIcon,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  Courier,
  CourierStatus,
  DeliveryRoute,
  DeliveryStatus,
  GeoPoint,
} from '../types';

interface GisRouteViewProps {
  kitchen: {
    name: string;
    address: string;
    coords: GeoPoint;
  };
  routes: DeliveryRoute[];
  couriers: Courier[];
  onUpdateRouteStatus: (routeId: number, status: DeliveryStatus) => Promise<void>;
  onReassignCourier: (routeId: number, courierId: number) => Promise<void>;
  onAddCourier: (payload: {
    courier_name: string;
    phone_number: string;
    vehicle_number: string;
  }) => Promise<void>;
  onUpdateCourierStatus: (courierId: number, status: CourierStatus) => Promise<void>;
  onDeleteCourier: (courierId: number) => Promise<void>;
}

export const GisRouteView: React.FC<GisRouteViewProps> = ({
  kitchen,
  routes,
  couriers,
  onUpdateRouteStatus,
  onReassignCourier,
  onAddCourier,
  onUpdateCourierStatus,
  onDeleteCourier,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [showCourierModal, setShowCourierModal] = useState(false);
  const [courierName, setCourierName] = useState('');
  const [courierPhone, setCourierPhone] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [confirmDeleteCourierId, setConfirmDeleteCourierId] = useState<number | null>(null);

  const activeRoutes = useMemo(
    () =>
      routes
        .filter((r) => r.delivery_status !== 'DELIVERED')
        .slice()
        .sort((a, b) => a.route_sequence - b.route_sequence),
    [routes]
  );

  const totalRouteMeters = useMemo(
    () => activeRoutes.reduce((sum, r) => sum + r.estimated_distance, 0),
    [activeRoutes]
  );

  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [kitchen.coords.lat, kitchen.coords.lng],
        zoom: 16,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      layerGroupRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const kitchenIcon = L.divIcon({
      className: 'custom-kitchen-marker',
      html: `<div style="background:#4A6B53;color:#FDFBF7;border:2px solid #FDFBF7;border-radius:9999px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 4px 10px rgba(0,0,0,0.25);">HQ</div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    L.marker([kitchen.coords.lat, kitchen.coords.lng], { icon: kitchenIcon })
      .addTo(layerGroup)
      .bindPopup(
        `<div style="font-family:sans-serif;font-size:12px;"><strong>${kitchen.name}</strong><br/>${kitchen.address}<br/>Titik Keberangkatan Kurir</div>`
      );

    if (activeRoutes.length > 0) {
      const pathCoords: L.LatLngExpression[] = [
        [kitchen.coords.lat, kitchen.coords.lng],
        ...activeRoutes.map(
          (r) => [r.destination_point.lat, r.destination_point.lng] as L.LatLngExpression
        ),
      ];

      L.polyline(pathCoords, {
        color: '#D9825B',
        weight: 4,
        opacity: 0.85,
        dashArray: '8, 6',
      }).addTo(layerGroup);

      activeRoutes.forEach((route) => {
        const bg = route.delivery_status === 'IN_TRANSIT' ? '#D9825B' : '#4A6B53';
        const stopIcon = L.divIcon({
          className: 'custom-stop-marker',
          html: `<div style="background:${bg};color:#FFFFFF;border:2px solid #FDFBF7;border-radius:9999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 3px 8px rgba(0,0,0,0.25);">#${route.route_sequence}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });

        L.marker([route.destination_point.lat, route.destination_point.lng], {
          icon: stopIcon,
        })
          .addTo(layerGroup)
          .bindPopup(
            `<div style="font-family:sans-serif;font-size:12px;">
              <strong>Antrian #${route.route_sequence}: ${route.kos_name}</strong><br/>
              Pemesan: ${route.customer_name}<br/>
              Kurir: ${route.courier_name}<br/>
              Jarak segmen: ${route.estimated_distance} m · Dari dapur: ${route.distance_from_kitchen} m
            </div>`
          );
      });

      const bounds = L.latLngBounds(pathCoords);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView([kitchen.coords.lat, kitchen.coords.lng], 16);
    }

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [kitchen, activeRoutes]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const focusStopOnMap = (point: GeoPoint) => {
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.flyTo([point.lat, point.lng], 17, { duration: 0.6 });
  };

  const handleCreateCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courierName.trim() || !courierPhone.trim() || !vehicleNumber.trim()) return;
    await onAddCourier({
      courier_name: courierName.trim(),
      phone_number: courierPhone.trim(),
      vehicle_number: vehicleNumber.trim(),
    });
    setCourierName('');
    setCourierPhone('');
    setVehicleNumber('');
    setShowCourierModal(false);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <RouteIcon className="w-5 h-5 text-ghibli-accent mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-ghibli-green">
                Peta Rute Antar Geospasial (Balun Ijuk)
              </h2>
              <p className="text-xs text-ghibli-lightgreen">
                Algoritma Nearest-Neighbor mengurutkan pemberhentian terpendek agar kurir tidak
                bolak-balik
              </p>
            </div>
          </div>
          <div className="text-xs text-ghibli-green font-semibold tabular-nums font-mono">
            Base: {kitchen.coords.lat.toFixed(4)}, {kitchen.coords.lng.toFixed(4)} · Total Lintasan:{' '}
            {totalRouteMeters.toLocaleString('id-ID')} m
          </div>
        </div>

        <div
          ref={mapContainerRef}
          className="w-full h-[280px] sm:h-[360px] lg:h-[400px] rounded-xl border border-ghibli-warmcream overflow-hidden bg-ghibli-softgreen/40"
        />

        <div>
          <h3 className="text-base font-bold text-ghibli-green mb-3">
            Antrian Rute Kurir Aktif ({activeRoutes.length} Titik)
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-ghibli-dark">
              <thead className="bg-ghibli-softgreen text-ghibli-green font-semibold border-b border-ghibli-warmcream">
                <tr>
                  <th className="py-3 px-3">Urutan</th>
                  <th className="py-3 px-3">Kos Tujuan</th>
                  <th className="py-3 px-3">Pemesan</th>
                  <th className="py-3 px-3">Kurir Bertugas</th>
                  <th className="py-3 px-3 text-right">Jarak Segmen</th>
                  <th className="py-3 px-3 text-right">Estimasi</th>
                  <th className="py-3 px-3 text-center">Aksi Pengantaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ghibli-softcream">
                {activeRoutes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-ghibli-lightgreen font-medium">
                      Semua pesanan sudah selesai diantar. Antrian rute kurir saat ini kosong.
                    </td>
                  </tr>
                ) : (
                  activeRoutes.map((route) => (
                    <tr key={route.route_id} className="hover:bg-ghibli-cream/60 transition-colors">
                      <td className="py-3 px-3 font-bold text-ghibli-green tabular-nums font-mono">
                        #{route.route_sequence}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => focusStopOnMap(route.destination_point)}
                          className="text-left font-bold text-ghibli-dark hover:text-ghibli-accent transition-colors flex items-center gap-1"
                        >
                          <Navigation className="w-3.5 h-3.5 text-ghibli-accent shrink-0" />
                          <span>{route.address_text}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 font-medium">{route.customer_name}</td>
                      <td className="py-3 px-3">
                        <select
                          value={route.courier_id}
                          onChange={(e) =>
                            onReassignCourier(route.route_id, Number(e.target.value))
                          }
                          className="h-8 px-2 border border-ghibli-warmcream rounded-lg bg-ghibli-cream text-xs"
                        >
                          {couriers.map((c) => (
                            <option key={c.courier_id} value={c.courier_id}>
                              {c.courier_name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-ghibli-green tabular-nums font-mono">
                        {route.estimated_distance.toLocaleString('id-ID')} m
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        ~{route.eta_minutes} menit
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-center gap-2">
                          {route.delivery_status === 'WAITING' && (
                            <button
                              type="button"
                              onClick={() => onUpdateRouteStatus(route.route_id, 'IN_TRANSIT')}
                              className="px-3 py-1.5 bg-ghibli-green text-white font-semibold rounded-lg hover:bg-ghibli-dark transition-colors flex items-center gap-1 whitespace-nowrap"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              Antar Sekarang
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onUpdateRouteStatus(route.route_id, 'DELIVERED')}
                            className="px-3 py-1.5 bg-ghibli-accent text-white font-semibold rounded-lg hover:opacity-90 transition-opacity flex items-center gap-1 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Selesai
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-white border border-ghibli-warmcream rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bike className="w-5 h-5 text-ghibli-accent" />
            <div>
              <h3 className="text-base font-bold text-ghibli-green">
                Armada Kurir Are Food
              </h3>
              <p className="text-xs text-ghibli-lightgreen">
                Sinkronisasi status kurir AVAILABLE, DELIVERING, atau OFFLINE
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCourierModal(true)}
            className="px-3.5 py-2 bg-ghibli-green text-white text-xs font-semibold rounded-xl hover:bg-ghibli-dark transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Kurir
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {couriers.map((courier) => (
            <div
              key={courier.courier_id}
              className="p-4 rounded-xl border border-ghibli-warmcream bg-ghibli-cream/60 flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-bold text-sm text-ghibli-dark">{courier.courier_name}</p>
                <p className="text-xs text-ghibli-lightgreen tabular-nums mt-0.5">
                  {courier.vehicle_number} · {courier.phone_number}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  value={courier.status}
                  onChange={(e) =>
                    onUpdateCourierStatus(courier.courier_id, e.target.value as CourierStatus)
                  }
                  className={`h-9 px-2.5 rounded-lg text-xs font-semibold border ${
                    courier.status === 'DELIVERING'
                      ? 'bg-amber-50 text-amber-900 border-amber-300'
                      : courier.status === 'AVAILABLE'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                  }`}
                >
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="DELIVERING">DELIVERING</option>
                  <option value="OFFLINE">OFFLINE</option>
                </select>
                {confirmDeleteCourierId === courier.courier_id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteCourier(courier.courier_id);
                        setConfirmDeleteCourierId(null);
                      }}
                      className="h-9 px-2 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700"
                    >
                      Ya
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCourierId(null)}
                      className="h-9 px-2 rounded-lg border border-ghibli-warmcream text-ghibli-green text-[11px] font-semibold hover:bg-ghibli-softcream"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCourierId(courier.courier_id)}
                    title={`Hapus kurir ${courier.courier_name}`}
                    aria-label={`Hapus kurir ${courier.courier_name}`}
                    className="h-9 w-9 rounded-lg border border-ghibli-warmcream text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {showCourierModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-ghibli-warmcream rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ghibli-green">Tambah Kurir Baru</h3>
              <button
                type="button"
                onClick={() => setShowCourierModal(false)}
                className="p-1 text-ghibli-lightgreen hover:text-ghibli-dark"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCourier} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1">
                  Nama Kurir
                </label>
                <input
                  type="text"
                  required
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="Contoh: Bagas Pratama"
                  className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1">
                  No. HP Kurir
                </label>
                <input
                  type="tel"
                  required
                  value={courierPhone}
                  onChange={(e) => setCourierPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ghibli-green mb-1">
                  Nomor Plat Kendaraan
                </label>
                <input
                  type="text"
                  required
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value)}
                  placeholder="BN 1234 AB"
                  className="w-full h-10 px-3 border border-ghibli-warmcream rounded-xl text-sm bg-ghibli-cream uppercase"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCourierModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-ghibli-green border border-ghibli-warmcream rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-ghibli-green text-white rounded-xl hover:bg-ghibli-dark"
                >
                  Simpan Kurir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
