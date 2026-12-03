import type { Express, NextFunction, Request, Response } from 'express';
import type {
  AlaCarteType,
  CashReconciliation,
  CourierStatus,
  DailyOperationalLog,
  DashboardSnapshot,
  DeliveryRoute,
  DeliveryStatus,
  KosLocation,
  MainMenuType,
  MenuTargetType,
  OperationalStage,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../frontend/src/types.ts';
import {
  KITCHEN_INFO,
  buildItemsSummary,
  computeOrderTotal,
  getTodayKeyWIB,
  haversineMeters,
} from '../config/constants.ts';
import { createSeedDatabase, ensureTodayOperationalLog } from '../db/jsonStore.ts';
import { recalculateRoutes } from '../services/routeOptimizer.ts';

interface ApiContext {
  getDb: () => DashboardSnapshot;
  setDb: (next: DashboardSnapshot) => void;
  persistDatabase: (snapshot: DashboardSnapshot) => Promise<void>;
  reloadFromExternalDb?: () => Promise<DashboardSnapshot | null>;
}

export function registerApiRoutes(expressApp: Express, ctx: ApiContext): void {
  const wrapAsync =
    (fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };

  const app = {
    get: (p: string, fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
      expressApp.get(p, wrapAsync(fn)),
    post: (p: string, fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
      expressApp.post(p, wrapAsync(fn)),
    patch: (p: string, fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
      expressApp.patch(p, wrapAsync(fn)),
    put: (p: string, fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
      expressApp.put(p, wrapAsync(fn)),
    delete: (p: string, fn: (req: Request, res: Response, next: NextFunction) => unknown) =>
      expressApp.delete(p, wrapAsync(fn)),
  };

  // API: Full Dashboard Snapshot
  app.get('/api/dashboard', async (_req, res) => {
    if (ctx.reloadFromExternalDb) {
      const fresh = await ctx.reloadFromExternalDb();
      if (fresh) {
        ctx.setDb(fresh);
      }
    }
    const db = ctx.getDb();
    const rolledOver = ensureTodayOperationalLog(db);
    recalculateRoutes(db);
    if (rolledOver) {
      await ctx.persistDatabase(db);
    }
    res.json(db);
  });

  // API: Add New Kos Location
  app.post('/api/locations', async (req, res) => {
    const db = ctx.getDb();
    const { name, lat, lng } = req.body as {
      name?: string;
      lat?: number;
      lng?: number;
    };

    if (
      !name ||
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      Number.isNaN(lat) ||
      Number.isNaN(lng)
    ) {
      res.status(400).json({ error: 'Nama kos, latitude, dan longitude wajib diisi dengan benar.' });
      return;
    }

    const exists = db.locations.find(
      (l) => l.name.toLowerCase() === name.trim().toLowerCase()
    );
    if (exists) {
      res.status(409).json({ error: 'Nama kos sudah terdaftar di peta.' });
      return;
    }

    const newLoc: KosLocation = {
      id: `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
      name: name.trim(),
      coords: { lat, lng },
      distanceFromKitchenMeters: haversineMeters(KITCHEN_INFO.coords, { lat, lng }),
    };

    db.locations.push(newLoc);
    await ctx.persistDatabase(db);
    res.status(201).json({ location: newLoc, snapshot: db });
  });

  // API: Create New Order (supports main_qty = 0 when ordering Ayam Saja)
  app.post('/api/orders', async (req, res) => {
    const db = ctx.getDb();
    const body = req.body as {
      customer_name?: string;
      phone_number?: string;
      kos_name?: string;
      room_detail?: string;
      menu_type?: MainMenuType;
      main_qty?: number;
      ala_carte_type?: AlaCarteType;
      ala_carte_qty?: number;
      add_nasi?: boolean;
      add_saos_baput?: boolean;
      add_saos_gepuk?: boolean;
      special_req?: string;
      pay_method?: PaymentMethod;
      pay_status?: PaymentStatus;
      courier_id?: number;
      custom_price?: number | null;
    };

    const customerName = body.customer_name?.trim();
    const kosName = body.kos_name?.trim();
    if (!customerName || !kosName) {
      res.status(400).json({ error: 'Nama pemesan dan kos tujuan wajib diisi.' });
      return;
    }

    const kosLocation = db.locations.find(
      (l) => l.name.toLowerCase() === kosName.toLowerCase()
    );
    if (!kosLocation) {
      res.status(400).json({ error: 'Lokasi kos tidak ditemukan pada peta GIS.' });
      return;
    }

    const menuType: MainMenuType =
      body.menu_type === 'gepuk_packet' ? 'gepuk_packet' : 'baput_packet';
    const mainQty = Math.max(0, Number(body.main_qty) || 0);
    const alaType: AlaCarteType =
      body.ala_carte_type === 'baput' || body.ala_carte_type === 'gepuk'
        ? body.ala_carte_type
        : 'none';
    const alaQty = alaType === 'none' ? 0 : Math.max(0, Number(body.ala_carte_qty) || 0);
    const addNasi = Boolean(body.add_nasi);
    const addSaosBaput = Boolean(body.add_saos_baput);
    const addSaosGepuk = Boolean(body.add_saos_gepuk);

    if (mainQty <= 0 && alaQty <= 0) {
      res
        .status(400)
        .json({ error: 'Isi minimal 1 porsi utama atau minimal 1 pcs Ayam Saja.' });
      return;
    }

    const autoTotalPrice = computeOrderTotal({
      menu_type: menuType,
      main_qty: mainQty,
      ala_carte_type: alaType,
      ala_carte_qty: alaQty,
      add_nasi: addNasi,
      add_saos_baput: addSaosBaput,
      add_saos_gepuk: addSaosGepuk,
    });
    const hasCustomPrice =
      typeof body.custom_price === 'number' &&
      !Number.isNaN(body.custom_price) &&
      body.custom_price > 0;
    const totalPrice = hasCustomPrice ? Math.round(body.custom_price!) : autoTotalPrice;

    const now = new Date().toISOString();
    const roomDetail = body.room_detail?.trim();
    const addressText = roomDetail ? `${kosLocation.name} (${roomDetail})` : kosLocation.name;
    const phone = body.phone_number?.trim() || '-';

    let customer = db.customers.find(
      (c) => c.customer_name.toLowerCase() === customerName.toLowerCase()
    );
    if (customer) {
      customer.address_text = addressText;
      customer.location = kosLocation.coords;
      if (phone !== '-') customer.phone_number = phone;
    } else {
      const nextCustId =
        db.customers.reduce((max, c) => Math.max(max, c.customer_id), 0) + 1;
      customer = {
        customer_id: nextCustId,
        customer_name: customerName,
        phone_number: phone,
        address_text: addressText,
        location: kosLocation.coords,
        created_at: now,
      };
      db.customers.push(customer);
    }

    const itemsSummary = buildItemsSummary({
      menu_type: menuType,
      main_qty: mainQty,
      ala_carte_type: alaType,
      ala_carte_qty: alaQty,
      add_nasi: addNasi,
      add_saos_baput: addSaosBaput,
      add_saos_gepuk: addSaosGepuk,
    });

    const nextOrderId =
      db.orders.reduce((max, o) => Math.max(max, o.order_id), 100) + 1;
    const newOrder: Order = {
      order_id: nextOrderId,
      customer_id: customer.customer_id,
      customer_name: customer.customer_name,
      phone_number: customer.phone_number,
      kos_name: kosLocation.name,
      address_text: addressText,
      items_summary: itemsSummary,
      menu_type: menuType,
      main_qty: mainQty,
      ala_carte_type: alaType,
      ala_carte_qty: alaQty,
      add_nasi: addNasi,
      add_saos_baput: addSaosBaput,
      add_saos_gepuk: addSaosGepuk,
      special_req: body.special_req?.trim() || '-',
      pay_method: body.pay_method || 'CASH',
      pay_status: body.pay_status === 'UNPAID' ? 'UNPAID' : 'PAID',
      order_date: now,
      total_price: totalPrice,
      order_status: 'PROCESSING',
    };
    db.orders.unshift(newOrder);
    db.stock.updated_at = now;

    const requestedCourier = db.couriers.find((c) => c.courier_id === Number(body.courier_id));
    const fallbackCourier =
      db.couriers.find((c) => c.status !== 'OFFLINE') || db.couriers[0];
    const assignedCourier = requestedCourier || fallbackCourier;

    if (assignedCourier) {
      const nextRouteId =
        db.delivery_routes.reduce((max, r) => Math.max(max, r.route_id), 0) + 1;
      const newRoute: DeliveryRoute = {
        route_id: nextRouteId,
        order_id: newOrder.order_id,
        courier_id: assignedCourier.courier_id,
        courier_name: assignedCourier.courier_name,
        customer_name: customer.customer_name,
        kos_name: kosLocation.name,
        address_text: addressText,
        destination_point: kosLocation.coords,
        route_sequence: 1,
        estimated_distance: kosLocation.distanceFromKitchenMeters,
        distance_from_kitchen: kosLocation.distanceFromKitchenMeters,
        eta_minutes: 2,
        delivery_status: 'WAITING',
      };
      db.delivery_routes.push(newRoute);
    }

    recalculateRoutes(db);
    await ctx.persistDatabase(db);

    res.status(201).json({ order: newOrder, snapshot: db });
  });

  // API: Edit Existing Order (items, add-ons, kos route, courier, payment method/status, order status)
  app.patch('/api/orders/:id', async (req, res) => {
    const db = ctx.getDb();
    const orderId = Number(req.params.id);
    const order = db.orders.find((o) => o.order_id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const body = req.body as {
      customer_name?: string;
      phone_number?: string;
      kos_name?: string;
      room_detail?: string;
      menu_type?: MainMenuType;
      main_qty?: number;
      ala_carte_type?: AlaCarteType;
      ala_carte_qty?: number;
      add_nasi?: boolean;
      add_saos_baput?: boolean;
      add_saos_gepuk?: boolean;
      special_req?: string;
      pay_method?: PaymentMethod;
      pay_status?: PaymentStatus;
      order_status?: OrderStatus;
      courier_id?: number;
      custom_price?: number | null;
    };

    const customerName = body.customer_name?.trim() || order.customer_name;
    const kosName = body.kos_name?.trim() || order.kos_name;
    const kosLocation = db.locations.find(
      (l) => l.name.toLowerCase() === kosName.toLowerCase()
    );
    if (!kosLocation) {
      res.status(400).json({ error: 'Lokasi kos tujuan tidak ditemukan pada peta GIS.' });
      return;
    }

    const menuType: MainMenuType =
      body.menu_type === 'gepuk_packet' || body.menu_type === 'baput_packet'
        ? body.menu_type
        : order.menu_type;
    const mainQty =
      body.main_qty !== undefined ? Math.max(0, Number(body.main_qty) || 0) : order.main_qty;
    const alaType: AlaCarteType =
      body.ala_carte_type === 'baput' ||
      body.ala_carte_type === 'gepuk' ||
      body.ala_carte_type === 'none'
        ? body.ala_carte_type
        : order.ala_carte_type;
    const alaQty =
      alaType === 'none'
        ? 0
        : body.ala_carte_qty !== undefined
          ? Math.max(0, Number(body.ala_carte_qty) || 0)
          : order.ala_carte_qty;

    if (mainQty <= 0 && alaQty <= 0) {
      res
        .status(400)
        .json({ error: 'Isi minimal 1 porsi utama atau minimal 1 pcs Ayam Saja.' });
      return;
    }

    const addNasi = body.add_nasi !== undefined ? Boolean(body.add_nasi) : order.add_nasi;
    const addSaosBaput =
      body.add_saos_baput !== undefined ? Boolean(body.add_saos_baput) : order.add_saos_baput;
    const addSaosGepuk =
      body.add_saos_gepuk !== undefined ? Boolean(body.add_saos_gepuk) : order.add_saos_gepuk;

    const roomDetail =
      body.room_detail !== undefined ? body.room_detail.trim() : '';
    const addressText =
      body.room_detail !== undefined
        ? roomDetail
          ? `${kosLocation.name} (${roomDetail})`
          : kosLocation.name
        : kosLocation.name === order.kos_name
          ? order.address_text
          : kosLocation.name;

    const phone =
      body.phone_number !== undefined ? body.phone_number.trim() || '-' : order.phone_number;

    const payMethod: PaymentMethod =
      body.pay_method === 'QRIS' || body.pay_method === 'TRANSFER' || body.pay_method === 'CASH'
        ? body.pay_method
        : order.pay_method;

    const payStatus: PaymentStatus =
      body.pay_status === 'PAID' || body.pay_status === 'UNPAID'
        ? body.pay_status
        : order.pay_status;

    const allowedStatuses: OrderStatus[] = [
      'PENDING',
      'PROCESSING',
      'SHIPPED',
      'COMPLETED',
      'CANCELLED',
    ];
    const orderStatus: OrderStatus =
      body.order_status && allowedStatuses.includes(body.order_status)
        ? body.order_status
        : order.order_status;

    const autoTotalPrice = computeOrderTotal({
      menu_type: menuType,
      main_qty: mainQty,
      ala_carte_type: alaType,
      ala_carte_qty: alaQty,
      add_nasi: addNasi,
      add_saos_baput: addSaosBaput,
      add_saos_gepuk: addSaosGepuk,
    });
    const hasCustomPrice =
      typeof body.custom_price === 'number' &&
      !Number.isNaN(body.custom_price) &&
      body.custom_price > 0;
    const totalPrice = hasCustomPrice ? Math.round(body.custom_price!) : autoTotalPrice;

    const itemsSummary = buildItemsSummary({
      menu_type: menuType,
      main_qty: mainQty,
      ala_carte_type: alaType,
      ala_carte_qty: alaQty,
      add_nasi: addNasi,
      add_saos_baput: addSaosBaput,
      add_saos_gepuk: addSaosGepuk,
    });

    // Update customer profile too
    const linkedCustomer = db.customers.find((c) => c.customer_id === order.customer_id);
    if (linkedCustomer) {
      linkedCustomer.customer_name = customerName;
      linkedCustomer.phone_number = phone;
      linkedCustomer.address_text = addressText;
      linkedCustomer.location = kosLocation.coords;
    }

    order.customer_name = customerName;
    order.phone_number = phone;
    order.kos_name = kosLocation.name;
    order.address_text = addressText;
    order.items_summary = itemsSummary;
    order.menu_type = menuType;
    order.main_qty = mainQty;
    order.ala_carte_type = alaType;
    order.ala_carte_qty = alaQty;
    order.add_nasi = addNasi;
    order.add_saos_baput = addSaosBaput;
    order.add_saos_gepuk = addSaosGepuk;
    order.special_req =
      body.special_req !== undefined ? body.special_req.trim() || '-' : order.special_req;
    order.pay_method = payMethod;
    order.pay_status = payStatus;
    order.order_status = orderStatus;
    order.total_price = totalPrice;

    // Update linked delivery route (kos destination, courier, delivery status)
    const linkedRoute = db.delivery_routes.find((r) => r.order_id === orderId);
    const chosenCourier =
      db.couriers.find((c) => c.courier_id === Number(body.courier_id)) ||
      db.couriers.find((c) => c.courier_id === linkedRoute?.courier_id) ||
      db.couriers[0];

    if (linkedRoute) {
      linkedRoute.customer_name = customerName;
      linkedRoute.kos_name = kosLocation.name;
      linkedRoute.address_text = addressText;
      linkedRoute.destination_point = kosLocation.coords;
      if (chosenCourier) {
        linkedRoute.courier_id = chosenCourier.courier_id;
        linkedRoute.courier_name = chosenCourier.courier_name;
      }
      if (orderStatus === 'SHIPPED') linkedRoute.delivery_status = 'IN_TRANSIT';
      else if (orderStatus === 'COMPLETED') linkedRoute.delivery_status = 'DELIVERED';
      else if (orderStatus === 'PENDING' || orderStatus === 'PROCESSING') {
        linkedRoute.delivery_status = 'WAITING';
      }
    } else if (chosenCourier && orderStatus !== 'CANCELLED') {
      const nextRouteId =
        db.delivery_routes.reduce((max, r) => Math.max(max, r.route_id), 0) + 1;
      db.delivery_routes.push({
        route_id: nextRouteId,
        order_id: order.order_id,
        courier_id: chosenCourier.courier_id,
        courier_name: chosenCourier.courier_name,
        customer_name: customerName,
        kos_name: kosLocation.name,
        address_text: addressText,
        destination_point: kosLocation.coords,
        route_sequence: 1,
        estimated_distance: kosLocation.distanceFromKitchenMeters,
        distance_from_kitchen: kosLocation.distanceFromKitchenMeters,
        eta_minutes: 2,
        delivery_status:
          orderStatus === 'COMPLETED'
            ? 'DELIVERED'
            : orderStatus === 'SHIPPED'
              ? 'IN_TRANSIT'
              : 'WAITING',
      });
    }

    db.stock.updated_at = new Date().toISOString();
    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json({ order, snapshot: db });
  });

// API: Delete Order (also removes linked route & syncs MySQL/JSON)
  app.delete('/api/orders/:id', async (req, res) => {
    const db = ctx.getDb();
    const orderId = Number(req.params.id);
    const exists = db.orders.some((o) => o.order_id === orderId);
    if (!exists) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    db.orders = db.orders.filter((o) => o.order_id !== orderId);
    db.delivery_routes = db.delivery_routes.filter((r) => r.order_id !== orderId);
    db.stock.updated_at = new Date().toISOString();

    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json(db);
  });



  // API: Toggle payment status (PAID / UNPAID)
  app.patch('/api/orders/:id/payment', async (req, res) => {
    const db = ctx.getDb();
    const orderId = Number(req.params.id);
    const order = db.orders.find((o) => o.order_id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const nextStatus = req.body?.pay_status as PaymentStatus | undefined;
    order.pay_status =
      nextStatus === 'PAID' || nextStatus === 'UNPAID'
        ? nextStatus
        : order.pay_status === 'PAID'
          ? 'UNPAID'
          : 'PAID';

    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Update order_status
  app.patch('/api/orders/:id/status', async (req, res) => {
    const db = ctx.getDb();
    const orderId = Number(req.params.id);
    const order = db.orders.find((o) => o.order_id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    const nextStatus = req.body?.order_status as OrderStatus;
    const allowed: OrderStatus[] = [
      'PENDING',
      'PROCESSING',
      'SHIPPED',
      'COMPLETED',
      'CANCELLED',
    ];
    if (!allowed.includes(nextStatus)) {
      res.status(400).json({ error: 'Status pesanan tidak valid.' });
      return;
    }

    order.order_status = nextStatus;
    const linkedRoute = db.delivery_routes.find((r) => r.order_id === orderId);
    if (linkedRoute) {
      if (nextStatus === 'SHIPPED') linkedRoute.delivery_status = 'IN_TRANSIT';
      if (nextStatus === 'COMPLETED') linkedRoute.delivery_status = 'DELIVERED';
    }

    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Update delivery_status on a route
  app.patch('/api/routes/:id/status', async (req, res) => {
    const db = ctx.getDb();
    const routeId = Number(req.params.id);
    const route = db.delivery_routes.find((r) => r.route_id === routeId);
    if (!route) {
      res.status(404).json({ error: 'Rute pengantaran tidak ditemukan.' });
      return;
    }

    const nextStatus = req.body?.delivery_status as DeliveryStatus;
    if (!['WAITING', 'IN_TRANSIT', 'DELIVERED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Status rute tidak valid.' });
      return;
    }

    route.delivery_status = nextStatus;
    const linkedOrder = db.orders.find((o) => o.order_id === route.order_id);
    if (linkedOrder) {
      if (nextStatus === 'WAITING') linkedOrder.order_status = 'PROCESSING';
      if (nextStatus === 'IN_TRANSIT') linkedOrder.order_status = 'SHIPPED';
      if (nextStatus === 'DELIVERED') linkedOrder.order_status = 'COMPLETED';
    }

    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Reassign courier on a route
  app.patch('/api/routes/:id/courier', async (req, res) => {
    const db = ctx.getDb();
    const routeId = Number(req.params.id);
    const courierId = Number(req.body?.courier_id);
    const route = db.delivery_routes.find((r) => r.route_id === routeId);
    const courier = db.couriers.find((c) => c.courier_id === courierId);

    if (!route || !courier) {
      res.status(404).json({ error: 'Rute atau kurir tidak ditemukan.' });
      return;
    }

    route.courier_id = courier.courier_id;
    route.courier_name = courier.courier_name;
    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Add & update courier
  app.post('/api/couriers', async (req, res) => {
    const db = ctx.getDb();
    const { courier_name, phone_number, vehicle_number } = req.body as {
      courier_name?: string;
      phone_number?: string;
      vehicle_number?: string;
    };
    if (!courier_name?.trim() || !phone_number?.trim() || !vehicle_number?.trim()) {
      res.status(400).json({ error: 'Nama kurir, nomor HP, dan plat kendaraan wajib diisi.' });
      return;
    }

    const nextId = db.couriers.reduce((m, c) => Math.max(m, c.courier_id), 0) + 1;
    db.couriers.push({
      courier_id: nextId,
      courier_name: courier_name.trim(),
      phone_number: phone_number.trim(),
      vehicle_number: vehicle_number.trim().toUpperCase(),
      status: 'AVAILABLE',
      created_at: new Date().toISOString(),
    });
    await ctx.persistDatabase(db);
    res.status(201).json(db);
  });

  app.patch('/api/couriers/:id', async (req, res) => {
    const db = ctx.getDb();
    const courierId = Number(req.params.id);
    const courier = db.couriers.find((c) => c.courier_id === courierId);
    if (!courier) {
      res.status(404).json({ error: 'Kurir tidak ditemukan.' });
      return;
    }
    const status = req.body?.status as CourierStatus;
    if (!['AVAILABLE', 'DELIVERING', 'OFFLINE'].includes(status)) {
      res.status(400).json({ error: 'Status kurir tidak valid.' });
      return;
    }
    courier.status = status;
    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  app.delete('/api/couriers/:id', async (req, res) => {
    const db = ctx.getDb();
    const courierId = Number(req.params.id);
    const exists = db.couriers.some((c) => c.courier_id === courierId);
    if (!exists) {
      res.status(404).json({ error: 'Kurir tidak ditemukan.' });
      return;
    }

    db.couriers = db.couriers.filter((c) => c.courier_id !== courierId);
    const replacement = db.couriers.find((c) => c.status !== 'OFFLINE') || db.couriers[0];
    if (replacement) {
      for (const route of db.delivery_routes) {
        if (route.courier_id === courierId) {
          route.courier_id = replacement.courier_id;
          route.courier_name = replacement.courier_name;
        }
      }
    } else {
      db.delivery_routes = db.delivery_routes.filter((r) => r.courier_id !== courierId);
    }

    recalculateRoutes(db);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Update unified daily chicken production stock
  app.put('/api/stock', async (req, res) => {
    const db = ctx.getDb();
    const totalProduced = Number(req.body?.total_produced_today);
    const dateKey = String(req.body?.date || getTodayKeyWIB());

    if (Number.isNaN(totalProduced) || totalProduced < 0) {
      res.status(400).json({ error: 'Jumlah produksi harus angka 0 atau lebih.' });
      return;
    }

    const cleanProduced = Math.floor(totalProduced);
    if (dateKey === getTodayKeyWIB()) {
      db.stock.total_produced_today = cleanProduced;
    }

    const existing = db.stock.daily_productions.find((d) => d.date === dateKey);
    if (existing) {
      existing.total_produced = cleanProduced;
    } else {
      db.stock.daily_productions.push({ date: dateKey, total_produced: cleanProduced });
    }
    db.stock.daily_productions.sort((a, b) => a.date.localeCompare(b.date));
    db.stock.updated_at = new Date().toISOString();

    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Raw Materials CRUD
  app.post('/api/raw-materials', async (req, res) => {
    const db = ctx.getDb();
    const name = String(req.body?.name || '').trim();
    const unit = String(req.body?.unit || 'gram').trim();
    const currentQty = Math.max(0, Number(req.body?.current_qty) || 0);
    const minThreshold = Math.max(0, Number(req.body?.min_threshold) || 0);
    const forMenu: MenuTargetType =
      req.body?.for_menu === 'baput' || req.body?.for_menu === 'gepuk'
        ? req.body.for_menu
        : 'both';

    if (!name) {
      res.status(400).json({ error: 'Nama bahan baku wajib diisi.' });
      return;
    }

    const nextId =
      db.stock.raw_materials.reduce((m, item) => Math.max(m, item.id), 0) + 1;
    db.stock.raw_materials.push({
      id: nextId,
      name,
      unit: unit || 'gram',
      current_qty: currentQty,
      min_threshold: minThreshold,
      for_menu: forMenu,
    });
    db.stock.updated_at = new Date().toISOString();
    await ctx.persistDatabase(db);
    res.status(201).json(db);
  });

  app.patch('/api/raw-materials/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    const item = db.stock.raw_materials.find((r) => r.id === id);
    if (!item) {
      res.status(404).json({ error: 'Bahan baku tidak ditemukan.' });
      return;
    }

    if (req.body?.current_qty !== undefined) {
      item.current_qty = Math.max(0, Number(req.body.current_qty) || 0);
    }
    if (req.body?.min_threshold !== undefined) {
      item.min_threshold = Math.max(0, Number(req.body.min_threshold) || 0);
    }
    if (
      req.body?.for_menu === 'baput' ||
      req.body?.for_menu === 'gepuk' ||
      req.body?.for_menu === 'both'
    ) {
      item.for_menu = req.body.for_menu;
    }
    if (req.body?.name) {
      item.name = String(req.body.name).trim();
    }

    db.stock.updated_at = new Date().toISOString();
    await ctx.persistDatabase(db);
    res.json(db);
  });

  app.delete('/api/raw-materials/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    db.stock.raw_materials = db.stock.raw_materials.filter((r) => r.id !== id);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Expenses (with pay_method: CASH | QRIS | TRANSFER)
  app.post('/api/expenses', async (req, res) => {
    const db = ctx.getDb();
    const description = String(req.body?.description || '').trim();
    const amount = Number(req.body?.amount) || 0;
    const payMethod: PaymentMethod =
      req.body?.pay_method === 'QRIS' || req.body?.pay_method === 'TRANSFER'
        ? req.body.pay_method
        : 'CASH';

    if (!description || amount <= 0) {
      res.status(400).json({ error: 'Keterangan dan nominal pengeluaran harus valid.' });
      return;
    }

    const nextId = db.expenses.reduce((m, e) => Math.max(m, e.expense_id), 0) + 1;
    db.expenses.unshift({
      expense_id: nextId,
      description,
      amount,
      pay_method: payMethod,
      created_at: new Date().toISOString(),
    });
    await ctx.persistDatabase(db);
    res.status(201).json(db);
  });

  app.delete('/api/expenses/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    db.expenses = db.expenses.filter((e) => e.expense_id !== id);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Cash Reconciliation (real QRIS & real Cash vs System)
  app.put('/api/reconciliation', async (req, res) => {
    const db = ctx.getDb();
    const date = String(req.body?.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Format tanggal rekonsiliasi tidak valid (YYYY-MM-DD).' });
      return;
    }

    const realQrisRaw = req.body?.real_qris;
    const realCashRaw = req.body?.real_cash;
    const realQris =
      realQrisRaw === null || realQrisRaw === '' || realQrisRaw === undefined
        ? null
        : Math.max(0, Number(realQrisRaw) || 0);
    const realCash =
      realCashRaw === null || realCashRaw === '' || realCashRaw === undefined
        ? null
        : Math.max(0, Number(realCashRaw) || 0);
    const notes = String(req.body?.notes || '').trim();

    const existing = db.reconciliations.find((r) => r.date === date);
    if (existing) {
      existing.real_qris = realQris;
      existing.real_cash = realCash;
      existing.notes = notes;
      existing.updated_at = new Date().toISOString();
    } else {
      const entry: CashReconciliation = {
        date,
        real_qris: realQris,
        real_cash: realCash,
        notes,
        updated_at: new Date().toISOString(),
      };
      db.reconciliations.push(entry);
    }

    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Unfulfilled Orders
  app.post('/api/unfulfilled', async (req, res) => {
    const db = ctx.getDb();
    const customer = String(req.body?.customer || '').trim();
    const item = String(req.body?.item || '').trim();
    const qty = Math.max(1, Number(req.body?.qty) || 1);
    const reason =
      req.body?.reason === 'BELUM_PRODUKSI' ? 'BELUM_PRODUKSI' : 'STOK_HABIS';
    const lost_revenue = Math.max(0, Number(req.body?.lost_revenue) || 0);

    if (!customer || !item) {
      res.status(400).json({ error: 'Nama pemesan dan item wajib diisi.' });
      return;
    }

    const nextId = db.unfulfilled_orders.reduce((m, u) => Math.max(m, u.id), 0) + 1;
    db.unfulfilled_orders.unshift({
      id: nextId,
      customer,
      item,
      qty,
      reason,
      lost_revenue,
      created_at: new Date().toISOString(),
    });
    await ctx.persistDatabase(db);
    res.status(201).json(db);
  });

  app.delete('/api/unfulfilled/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    db.unfulfilled_orders = db.unfulfilled_orders.filter((u) => u.id !== id);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Marketing Schedule
  app.post('/api/marketing', async (req, res) => {
    const db = ctx.getDb();
    const scheduled_date = String(req.body?.scheduled_date || getTodayKeyWIB()).trim();
    const activity = String(req.body?.activity || '').trim();
    const video_url = String(req.body?.video_url || '').trim();
    if (!scheduled_date || !activity) {
      res.status(400).json({ error: 'Tanggal dan agenda promosi wajib diisi.' });
      return;
    }
    const nextId = db.marketing_schedule.reduce((m, s) => Math.max(m, s.id), 0) + 1;
    db.marketing_schedule.push({
      id: nextId,
      scheduled_date,
      activity,
      video_url,
      completed: false,
    });
    await ctx.persistDatabase(db);
    res.status(201).json(db);
  });

  app.patch('/api/marketing/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    const item = db.marketing_schedule.find((m) => m.id === id);
    if (!item) {
      res.status(404).json({ error: 'Jadwal marketing tidak ditemukan.' });
      return;
    }
    if (req.body?.scheduled_date !== undefined) {
      item.scheduled_date = String(req.body.scheduled_date).trim();
    }
    if (req.body?.activity !== undefined) {
      item.activity = String(req.body.activity).trim();
    }
    if (req.body?.video_url !== undefined) {
      item.video_url = String(req.body.video_url).trim();
    }
    if (req.body?.completed !== undefined) {
      item.completed = Boolean(req.body.completed);
      item.completed_at = item.completed ? new Date().toISOString() : undefined;
    }
    await ctx.persistDatabase(db);
    res.json(db);
  });

  app.delete('/api/marketing/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    db.marketing_schedule = db.marketing_schedule.filter((m) => m.id !== id);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Operational SOP
  app.post('/api/sop', async (req, res) => {
    const db = ctx.getDb();
    const instruction = String(req.body?.instruction || '').trim();
    const start_time = String(req.body?.start_time || '08:00').trim();
    const end_time = String(req.body?.end_time || '17:00').trim();
    if (!instruction) {
      res.status(400).json({ error: 'Instruksi SOP wajib diisi.' });
      return;
    }
    const nextId = db.sop_list.reduce((m, s) => Math.max(m, s.id), 0) + 1;
    db.sop_list.push({
      id: nextId,
      instruction,
      start_time,
      end_time,
      done_today: false,
    });
    await ctx.persistDatabase(db);
    res.status(201).json(db);
  });

  app.patch('/api/sop/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    const item = db.sop_list.find((s) => s.id === id);
    if (!item) {
      res.status(404).json({ error: 'SOP tidak ditemukan.' });
      return;
    }
    if (req.body?.instruction !== undefined) {
      item.instruction = String(req.body.instruction).trim();
    }
    if (req.body?.start_time !== undefined) {
      item.start_time = String(req.body.start_time).trim();
    }
    if (req.body?.end_time !== undefined) {
      item.end_time = String(req.body.end_time).trim();
    }
    if (req.body?.done_today !== undefined) {
      item.done_today = Boolean(req.body.done_today);
    }
    await ctx.persistDatabase(db);
    res.json(db);
  });

  app.delete('/api/sop/:id', async (req, res) => {
    const db = ctx.getDb();
    const id = Number(req.params.id);
    db.sop_list = db.sop_list.filter((s) => s.id !== id);
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Daily Operational One-Click Milestones
  app.post('/api/operational/stamp', async (req, res) => {
    const db = ctx.getDb();
    const stage = req.body?.stage as OperationalStage;
    const validStages: OperationalStage[] = [
      'mulai',
      'produksi',
      'selesai_produksi',
      'start_pengantaran',
      'selesai_operasional',
    ];
    if (!validStages.includes(stage)) {
      res.status(400).json({ error: 'Tahap operasional tidak valid.' });
      return;
    }

    const todayKey = getTodayKeyWIB();
    let log: DailyOperationalLog | undefined = db.operational_logs.find(
      (l) => l.date === todayKey
    );
    if (!log) {
      log = {
        date: todayKey,
        mulai_at: null,
        produksi_at: null,
        selesai_produksi_at: null,
        start_pengantaran_at: null,
        selesai_operasional_at: null,
      };
      db.operational_logs.unshift(log);
    }

    const nowIso = new Date().toISOString();
    if (stage === 'mulai') log.mulai_at = nowIso;
    if (stage === 'produksi') log.produksi_at = nowIso;
    if (stage === 'selesai_produksi') log.selesai_produksi_at = nowIso;
    if (stage === 'start_pengantaran') log.start_pengantaran_at = nowIso;
    if (stage === 'selesai_operasional') log.selesai_operasional_at = nowIso;

    await ctx.persistDatabase(db);
    res.json(db);
  });

  app.post('/api/operational/reset', async (_req, res) => {
    const db = ctx.getDb();
    const todayKey = getTodayKeyWIB();
    const log = db.operational_logs.find((l) => l.date === todayKey);
    if (log) {
      log.mulai_at = null;
      log.produksi_at = null;
      log.selesai_produksi_at = null;
      log.start_pengantaran_at = null;
      log.selesai_operasional_at = null;
    }
    await ctx.persistDatabase(db);
    res.json(db);
  });

  // API: Reset to Clean Empty State (keep kos locations, couriers, raw materials & SOP)
  app.post('/api/reset-clean', async (_req, res) => {
    const currentDb = ctx.getDb();
    const nextDb = createSeedDatabase();
    if (currentDb.locations.length > 0) {
      nextDb.locations = currentDb.locations;
    }
    if (currentDb.couriers.length > 0) {
      nextDb.couriers = currentDb.couriers.map((c) => ({ ...c, status: 'AVAILABLE' }));
    }
    ctx.setDb(nextDb);
    await ctx.persistDatabase(nextDb);
    res.json(nextDb);
  });

  // API: Reset Demo Data (alias to clean database)
  app.post('/api/reset-demo', async (_req, res) => {
    const nextDb = createSeedDatabase();
    ctx.setDb(nextDb);
    await ctx.persistDatabase(nextDb);
    res.json(nextDb);
  });
}
