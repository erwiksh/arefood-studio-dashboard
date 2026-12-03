-- =============================================================================
-- ARE FOOD GEOSPATIAL DATABASE SCHEMA (MySQL 8.4.3 / phpMyAdmin / Laragon)
-- Nama Database : arefood_route_db
-- Penulis       : Erwiyana (3042411046 - 24BD1)
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `arefood_route_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `arefood_route_db`;

-- =============================================================================
-- 4 TABEL UTAMA SESUAI PROPOSAL PROYEK
-- =============================================================================

-- 1. Tabel Pelanggan (Spatial POINT SRID 4326 untuk koordinat GPS pelanggan)
CREATE TABLE IF NOT EXISTS `customers` (
  `customer_id` INT NOT NULL AUTO_INCREMENT,
  `customer_name` VARCHAR(100) NOT NULL,
  `phone_number` VARCHAR(15) NOT NULL DEFAULT '-',
  `address_text` TEXT NOT NULL,
  `location` POINT NOT NULL SRID 4326,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`customer_id`),
  SPATIAL INDEX `idx_customers_location` (`location`)
) ENGINE=InnoDB;

-- 2. Tabel Kurir
CREATE TABLE IF NOT EXISTS `couriers` (
  `courier_id` INT NOT NULL AUTO_INCREMENT,
  `courier_name` VARCHAR(100) NOT NULL,
  `phone_number` VARCHAR(15) NOT NULL,
  `vehicle_number` VARCHAR(15) NOT NULL,
  `status` ENUM('AVAILABLE', 'DELIVERING', 'OFFLINE') NOT NULL DEFAULT 'AVAILABLE',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`courier_id`)
) ENGINE=InnoDB;

-- 3. Tabel Pesanan (Orders)
CREATE TABLE IF NOT EXISTS `orders` (
  `order_id` INT NOT NULL AUTO_INCREMENT,
  `customer_id` INT NOT NULL,
  `order_date` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `total_price` DECIMAL(10, 2) NOT NULL,
  `order_status` ENUM('PENDING', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  PRIMARY KEY (`order_id`),
  KEY `fk_orders_customer` (`customer_id`),
  CONSTRAINT `fk_orders_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`customer_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Tabel Rute Pengantaran Geospasial (Delivery Routes)
CREATE TABLE IF NOT EXISTS `delivery_routes` (
  `route_id` INT NOT NULL AUTO_INCREMENT,
  `order_id` INT NOT NULL,
  `courier_id` INT NOT NULL,
  `destination_point` POINT NOT NULL SRID 4326,
  `route_sequence` INT NOT NULL DEFAULT 1,
  `estimated_distance` DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  `delivery_status` ENUM('WAITING', 'IN_TRANSIT', 'DELIVERED') NOT NULL DEFAULT 'WAITING',
  PRIMARY KEY (`route_id`),
  KEY `fk_routes_order` (`order_id`),
  KEY `fk_routes_courier` (`courier_id`),
  SPATIAL INDEX `idx_routes_destination` (`destination_point`),
  CONSTRAINT `fk_routes_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_routes_courier` FOREIGN KEY (`courier_id`) REFERENCES `couriers` (`courier_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =============================================================================
-- TABEL PENDUKUNG OPERASIONAL KASIR, STOK, KEUANGAN & JADWAL
-- =============================================================================

CREATE TABLE IF NOT EXISTS `kos_locations` (
  `id` VARCHAR(100) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `location` POINT NOT NULL SRID 4326,
  `distance_from_kitchen_meters` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  SPATIAL INDEX `idx_kos_location` (`location`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `order_details` (
  `order_id` INT NOT NULL,
  `kos_name` VARCHAR(120) NOT NULL,
  `items_summary` TEXT NOT NULL,
  `menu_type` ENUM('baput_packet', 'gepuk_packet') NOT NULL DEFAULT 'baput_packet',
  `main_qty` INT NOT NULL DEFAULT 1,
  `ala_carte_type` ENUM('none', 'baput', 'gepuk') NOT NULL DEFAULT 'none',
  `ala_carte_qty` INT NOT NULL DEFAULT 0,
  `add_nasi` TINYINT(1) NOT NULL DEFAULT 0,
  `add_saos_baput` TINYINT(1) NOT NULL DEFAULT 0,
  `add_saos_gepuk` TINYINT(1) NOT NULL DEFAULT 0,
  `special_req` VARCHAR(255) NOT NULL DEFAULT '-',
  `pay_method` ENUM('CASH', 'QRIS', 'TRANSFER') NOT NULL DEFAULT 'CASH',
  `pay_status` ENUM('PAID', 'UNPAID') NOT NULL DEFAULT 'PAID',
  PRIMARY KEY (`order_id`),
  CONSTRAINT `fk_order_details_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `daily_productions` (
  `prod_date` DATE NOT NULL,
  `total_produced` INT NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`prod_date`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `raw_materials` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'gram',
  `current_qty` INT NOT NULL DEFAULT 0,
  `min_threshold` INT NOT NULL DEFAULT 0,
  `for_menu` ENUM('baput', 'gepuk', 'both') NOT NULL DEFAULT 'both',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `expenses` (
  `expense_id` INT NOT NULL AUTO_INCREMENT,
  `description` VARCHAR(255) NOT NULL,
  `amount` DECIMAL(10, 2) NOT NULL,
  `pay_method` ENUM('CASH', 'QRIS', 'TRANSFER') NOT NULL DEFAULT 'CASH',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`expense_id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `cash_reconciliations` (
  `recon_date` DATE NOT NULL,
  `real_qris` DECIMAL(10, 2) NULL,
  `real_cash` DECIMAL(10, 2) NULL,
  `notes` VARCHAR(255) NOT NULL DEFAULT '',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`recon_date`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `unfulfilled_orders` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `customer` VARCHAR(120) NOT NULL,
  `item` VARCHAR(255) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `reason` ENUM('STOK_HABIS', 'BELUM_PRODUKSI') NOT NULL DEFAULT 'STOK_HABIS',
  `lost_revenue` DECIMAL(10, 2) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `marketing_schedule` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `scheduled_date` DATE NOT NULL,
  `activity` VARCHAR(255) NOT NULL,
  `video_url` VARCHAR(500) NOT NULL DEFAULT '',
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completed_at` TIMESTAMP NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `sop_list` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `instruction` TEXT NOT NULL,
  `start_time` VARCHAR(10) NOT NULL DEFAULT '08:00',
  `end_time` VARCHAR(10) NOT NULL DEFAULT '17:00',
  `done_today` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `operational_logs` (
  `op_date` DATE NOT NULL,
  `mulai_at` DATETIME NULL,
  `produksi_at` DATETIME NULL,
  `selesai_produksi_at` DATETIME NULL,
  `start_pengantaran_at` DATETIME NULL,
  `selesai_operasional_at` DATETIME NULL,
  PRIMARY KEY (`op_date`)
) ENGINE=InnoDB;

-- =============================================================================
-- CONTOH QUERY GEOSPASIAL: MENGHITUNG JARAK & MENGURUTKAN RUTE TERDEKAT
-- Titik Dapur Kitchen Are Food: (-2.063645238492834, 106.07591459446306)
-- =============================================================================
SELECT
  dr.route_id,
  o.order_id,
  c.customer_name,
  c.address_text,
  cr.courier_name,
  ROUND(
    ST_Distance_Sphere(
      ST_GeomFromText('POINT(-2.063645238492834 106.07591459446306)', 4326),
      dr.destination_point
    ),
    2
  ) AS jarak_meter,
  dr.route_sequence,
  dr.delivery_status
FROM `delivery_routes` dr
JOIN `orders` o ON dr.order_id = o.order_id
JOIN `customers` c ON o.customer_id = c.customer_id
JOIN `couriers` cr ON dr.courier_id = cr.courier_id
WHERE dr.delivery_status IN ('WAITING', 'IN_TRANSIT')
ORDER BY jarak_meter ASC;
