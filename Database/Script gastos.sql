-- ============================================================
-- CIGARRERÍA JJ — GASTOS DESDE LA CAJA PRINCIPAL
-- MySQL 8.0.16 o superior
-- ============================================================
--
-- Gastos del negocio pagados con dinero de la caja Principal
-- (almuerzo, empanadas, sándwiches...).
--
--   1. libro_mayor.tipo_movimiento admite 'gasto'.
--   2. Nueva tabla gastos: descripción libre, monto, método con que se
--      pagó, quién lo registró y su anulación (si la hubo). Cada gasto
--      apunta a su salida en el libro mayor (id_movimiento) y, si se
--      anula, al movimiento inverso (id_movimiento_reversion).
--   3. cierres_dia.total_gastos: total de gastos vigentes del turno,
--      guardado en el cierre.
--
-- Un gasto con un método de efectivo también resta del efectivo
-- estimado del turno; con Nequi, tarjeta, etc. solo baja el saldo de
-- Principal (REGLAS §8.9).
--
-- Ejecutar UNA sola vez, sobre la base autorizada (REGLAS §2):
--   contenedor cigarreria_mysql, base Cigarreria_JJ.
-- No borra datos. Los ALTER TABLE de MySQL se confirman solos.
-- ============================================================

USE Cigarreria_JJ;

-- Comprobación visual antes de continuar: servidor y base de destino.
SELECT @@hostname AS servidor, DATABASE() AS base_de_datos;

-- ------------------------------------------------------------
-- 1. Nuevo tipo de movimiento 'gasto' (se conservan todos los demás).
-- ------------------------------------------------------------
ALTER TABLE libro_mayor
    MODIFY COLUMN tipo_movimiento ENUM(
        'venta',
        'abono_deuda',
        'transferencia_deuda',
        'pago_tercero',
        'envio_bolsillos',
        'movimiento_bolsillo',
        'pago_compra',
        'devolucion_compra',
        'compensacion',
        'transferencia',
        'ajuste',
        'reversion',
        'gasto',
        'otro'
    ) NOT NULL;

-- ------------------------------------------------------------
-- 2. Tabla de gastos.
-- ------------------------------------------------------------
CREATE TABLE gastos (
    id_gasto INT AUTO_INCREMENT PRIMARY KEY,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    descripcion VARCHAR(255) NOT NULL,
    monto DECIMAL(12,2) NOT NULL,
    id_metodo INT NOT NULL,
    id_usuario INT NOT NULL,
    id_movimiento BIGINT NOT NULL,
    estado ENUM('activo', 'anulado') NOT NULL DEFAULT 'activo',
    fecha_anulacion TIMESTAMP NULL,
    id_usuario_anulacion INT NULL,
    motivo_anulacion VARCHAR(255) NULL,
    id_movimiento_reversion BIGINT NULL,
    clave_operacion VARCHAR(100) NULL,

    CONSTRAINT uq_gastos_movimiento UNIQUE (id_movimiento),
    CONSTRAINT uq_gastos_movimiento_reversion UNIQUE (id_movimiento_reversion),
    CONSTRAINT uq_gastos_clave_operacion UNIQUE (clave_operacion),

    INDEX idx_gastos_fecha (fecha),
    INDEX idx_gastos_fecha_anulacion (fecha_anulacion),

    CONSTRAINT fk_gastos_metodo
        FOREIGN KEY (id_metodo)
        REFERENCES metodos_pago(id_metodo),

    CONSTRAINT fk_gastos_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT fk_gastos_usuario_anulacion
        FOREIGN KEY (id_usuario_anulacion)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT fk_gastos_movimiento
        FOREIGN KEY (id_movimiento)
        REFERENCES libro_mayor(id_movimiento),

    CONSTRAINT fk_gastos_movimiento_reversion
        FOREIGN KEY (id_movimiento_reversion)
        REFERENCES libro_mayor(id_movimiento),

    CONSTRAINT chk_gastos_monto
        CHECK (monto > 0),

    -- Anulado <=> tiene fecha, usuario y movimiento de reversión.
    CONSTRAINT chk_gastos_anulacion
        CHECK (
            (estado = 'activo'
                AND fecha_anulacion IS NULL
                AND id_usuario_anulacion IS NULL
                AND id_movimiento_reversion IS NULL)
            OR (estado = 'anulado'
                AND fecha_anulacion IS NOT NULL
                AND id_usuario_anulacion IS NOT NULL
                AND id_movimiento_reversion IS NOT NULL)
        )
);

-- ------------------------------------------------------------
-- 3. Total de gastos guardado en cada cierre.
-- ------------------------------------------------------------
ALTER TABLE cierres_dia
    ADD COLUMN total_gastos DECIMAL(12,2) NOT NULL DEFAULT 0
        COMMENT 'Gastos vigentes del turno (salidas de Principal tipo gasto)'
        AFTER total_abonos,
    ADD CONSTRAINT chk_cierres_dia_gastos CHECK (total_gastos >= 0);

-- ------------------------------------------------------------
-- 4. Verificación.
-- ------------------------------------------------------------
SHOW COLUMNS FROM libro_mayor LIKE 'tipo_movimiento';
SHOW CREATE TABLE gastos;
SHOW COLUMNS FROM cierres_dia LIKE 'total_gastos';
