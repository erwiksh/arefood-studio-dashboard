-- =============================================================================
-- RESET DATA TRANSAKSI ARE FOOD STUDIO (MULAI DARI NOL / BERSIH)
-- Jalankan file ini di phpMyAdmin (Database: arefood_route_db -> Tab SQL)
-- untuk mengosongkan semua transaksi uji coba sambil tetap mempertahankan
-- daftar titik kos (kos_locations), kurir (couriers), bahan baku & SOP.
-- =============================================================================

USE `arefood_route_db`;

SET FOREIGN_KEY_CHECKS = 0;

TRUNCATE TABLE `delivery_routes`;
TRUNCATE TABLE `order_details`;
TRUNCATE TABLE `orders`;
TRUNCATE TABLE `customers`;
TRUNCATE TABLE `daily_productions`;
TRUNCATE TABLE `expenses`;
TRUNCATE TABLE `cash_reconciliations`;
TRUNCATE TABLE `unfulfilled_orders`;
TRUNCATE TABLE `marketing_schedule`;
TRUNCATE TABLE `operational_logs`;

UPDATE `couriers` SET `status` = 'AVAILABLE';
UPDATE `sop_list` SET `done_today` = 0;

SET FOREIGN_KEY_CHECKS = 1;
