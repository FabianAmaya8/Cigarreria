-- ============================================================
-- CIGARRERÍA JJ — VUELTAS EN LA TABLA VENTAS
-- MySQL 8.0.16 o superior
-- ============================================================
--
-- Agrega ventas.vueltas: cuánto se le devolvió al cliente en la venta.
-- Es un dato INFORMATIVO (recibo e historial). No reemplaza a las filas
-- 'vuelto' de pagos_venta, que siguen siendo las que usan el efectivo
-- estimado del turno y los cierres (REGLAS §8.5 y §8.6).
--
-- Por qué hace falta: con la regla F1, si las vueltas salen por el mismo
-- método con que se pagó (efectivo con efectivo) se guarda solo el pago
-- neto y no queda ninguna fila 'vuelto'. Por eso al consultar una venta
-- las vueltas salían en 0 aunque sí se hubieran entregado.
--
-- Lo recibido del cliente se deduce: total recibido = total + vueltas.
--
-- Ejecutar UNA sola vez, sobre la base autorizada (REGLAS §2):
--   contenedor cigarreria_mysql, base Cigarreria_JJ.
-- No borra datos.
-- ============================================================

USE Cigarreria_JJ;

-- Comprobación visual antes de continuar: servidor y base de destino.
SELECT @@hostname AS servidor, DATABASE() AS base_de_datos;

START TRANSACTION;

-- ------------------------------------------------------------
-- 1. Nueva columna (las ventas existentes quedan en 0).
-- ------------------------------------------------------------
-- Nota: en MySQL los ALTER TABLE confirman la transacción por sí solos;
-- START TRANSACTION solo agrupa la actualización del paso 2.
ALTER TABLE ventas
    ADD COLUMN vueltas DECIMAL(12,2) NOT NULL DEFAULT 0
        COMMENT 'Vueltas entregadas al cliente (informativo; el efectivo usa pagos_venta)'
        AFTER total,
    ADD CONSTRAINT chk_ventas_vueltas CHECK (vueltas >= 0);

-- ------------------------------------------------------------
-- 2. Recuperar las vueltas de ventas anteriores cuando se pueda.
-- ------------------------------------------------------------
-- Solo se conocen las que quedaron como fila 'vuelto' (pago por un
-- método distinto al efectivo, con vueltas en efectivo). Las de
-- efectivo con efectivo no se guardaron en ningún lado y quedan en 0.
UPDATE ventas v
JOIN (
    SELECT id_venta, SUM(monto) AS total_vueltas
    FROM pagos_venta
    WHERE tipo = 'vuelto'
      AND id_venta IS NOT NULL
    GROUP BY id_venta
) p ON p.id_venta = v.id_venta
SET v.vueltas = p.total_vueltas;

COMMIT;

-- ------------------------------------------------------------
-- 3. Verificación.
-- ------------------------------------------------------------
SHOW COLUMNS FROM ventas LIKE 'vueltas';

SELECT
    COUNT(*) AS ventas,
    SUM(vueltas > 0) AS ventas_con_vueltas,
    SUM(vueltas) AS total_vueltas
FROM ventas;
