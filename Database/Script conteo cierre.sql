-- ============================================================
-- CIGARRERÍA JJ — CONTEO FÍSICO TAMBIÉN EN EL CIERRE DE MAÑANA
-- MySQL 8.0.16 o superior
-- ============================================================
--
-- Antes: el cierre de mañana no admitía conteo físico
-- (chk_cierres_dia_manana exigía efectivo_contado_total IS NULL).
-- Ahora el conteo es por caja y opcional en ambos turnos: se puede
-- contar solo Recargas y Chance y dejar Principal sin contar
-- (REGLAS §11). El envío a bolsillos sigue siendo solo de noche.
--
-- efectivo_contado_total y diferencia_efectivo solo se llenan cuando
-- se cuentan las tres cajas (el efectivo estimado es global).
--
-- Ejecutar UNA sola vez, sobre la base autorizada (REGLAS §2):
--   contenedor cigarreria_mysql, base Cigarreria_JJ.
-- No modifica datos.
-- ============================================================

USE Cigarreria_JJ;

-- Comprobación visual antes de continuar: servidor y base de destino.
SELECT @@hostname AS servidor, DATABASE() AS base_de_datos;

ALTER TABLE cierres_dia
    DROP CHECK chk_cierres_dia_manana;

ALTER TABLE cierres_dia
    ADD CONSTRAINT chk_cierres_dia_manana
        CHECK (
            turno = 'noche'
            OR (
                total_enviado_bolsillos = 0
                AND cantidad_a_dejar IS NULL
            )
        );

-- Verificación.
SELECT CONSTRAINT_NAME, CHECK_CLAUSE
FROM information_schema.CHECK_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME = 'chk_cierres_dia_manana';
