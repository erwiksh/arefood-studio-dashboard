import type { DashboardSnapshot, DeliveryRoute, GeoPoint } from '../../frontend/src/types.ts';
import { haversineMeters } from '../config/constants.ts';

/**
 * Optimasi Rute Geospasial (Nearest-Neighbor Shortest Path dari Titik Kitchen).
 */
export function recalculateRoutes(db: DashboardSnapshot): void {
  const activeRoutes = db.delivery_routes.filter((r) => {
    const order = db.orders.find((o) => o.order_id === r.order_id);
    return r.delivery_status !== 'DELIVERED' && order?.order_status !== 'CANCELLED';
  });

  const remaining = [...activeRoutes];
  const ordered: DeliveryRoute[] = [];
  let currentPoint: GeoPoint = db.kitchen.coords;
  let cumulativeDistance = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestLegDist = haversineMeters(currentPoint, remaining[0].destination_point);

    for (let i = 1; i < remaining.length; i++) {
      const dist = haversineMeters(currentPoint, remaining[i].destination_point);
      if (dist < bestLegDist) {
        bestLegDist = dist;
        bestIdx = i;
      }
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    cumulativeDistance += bestLegDist;
    chosen.route_sequence = ordered.length + 1;
    chosen.estimated_distance = bestLegDist;
    chosen.distance_from_kitchen = haversineMeters(
      db.kitchen.coords,
      chosen.destination_point
    );
    chosen.eta_minutes = Math.max(1, Math.ceil(cumulativeDistance / 220) + ordered.length);

    ordered.push(chosen);
    currentPoint = chosen.destination_point;
  }

  for (const r of db.delivery_routes) {
    if (!ordered.includes(r)) {
      r.route_sequence = 0;
    }
  }

  for (const c of db.couriers) {
    if (c.status === 'OFFLINE') continue;
    const hasInTransit = db.delivery_routes.some(
      (r) => r.courier_id === c.courier_id && r.delivery_status === 'IN_TRANSIT'
    );
    c.status = hasInTransit ? 'DELIVERING' : 'AVAILABLE';
  }
}
