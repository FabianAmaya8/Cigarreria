
USE Cigarreria_JJ;

-- ============================================================
-- MIGRACIÓN: PRODUCTOS Y PRESENTACIONES
-- MySQL 8.0
-- ============================================================


-- ============================================================
-- 1. CREAR TABLA DE PRESENTACIONES
-- ============================================================

CREATE TABLE presentaciones_producto (
    id_presentacion INT AUTO_INCREMENT PRIMARY KEY,

    id_producto INT NOT NULL,

    nombre VARCHAR(100) NOT NULL,

    cantidad_base INT UNSIGNED NOT NULL,

    precio_venta DECIMAL(12,2) NOT NULL DEFAULT 0,

    codigo_barras VARCHAR(50) NULL,

    imagen VARCHAR(255) NULL,

    es_unidad_base BOOLEAN NOT NULL DEFAULT FALSE,

    permite_compra BOOLEAN NOT NULL DEFAULT TRUE,

    permite_venta BOOLEAN NOT NULL DEFAULT TRUE,

    activo BOOLEAN NOT NULL DEFAULT TRUE,

    -- Permite garantizar una sola presentación base por producto.
    id_producto_base INT
        GENERATED ALWAYS AS (
            CASE
                WHEN es_unidad_base = TRUE THEN id_producto
                ELSE NULL
            END
        ) STORED,

    CONSTRAINT uq_presentacion_producto_nombre
        UNIQUE (id_producto, nombre),

    CONSTRAINT uq_presentacion_codigo_barras
        UNIQUE (codigo_barras),

    CONSTRAINT uq_presentacion_base_producto
        UNIQUE (id_producto_base),

    -- Necesario para las relaciones compuestas.
    CONSTRAINT uq_presentacion_id_producto
        UNIQUE (id_presentacion, id_producto),

    CONSTRAINT chk_presentacion_cantidad_base
        CHECK (cantidad_base > 0),

    CONSTRAINT fk_presentacion_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto)
);


-- ============================================================
-- 2. MIGRAR LOS DATOS ACTUALES DE PRODUCTOS
-- ============================================================

-- Cada producto existente tendrá una presentación base.
-- Se trasladan el código de barras, precio e imagen actuales.

INSERT INTO presentaciones_producto (
    id_producto,
    nombre,
    cantidad_base,
    precio_venta,
    codigo_barras,
    imagen,
    es_unidad_base,
    permite_compra,
    permite_venta,
    activo
)
SELECT
    p.id_producto,
    'Unidad base',
    1,
    p.precio_venta,
    p.codigo_barras,
    p.imagen,
    TRUE,
    TRUE,
    TRUE,
    p.activo
FROM productos p;


-- ============================================================
-- 3. PREPARAR INVENTARIO PARA LAS PRESENTACIONES
-- ============================================================

-- Se agrega una clave compuesta para garantizar que una
-- presentación pertenezca al mismo producto del inventario.

ALTER TABLE inventario
    ADD CONSTRAINT uq_inventario_id_producto
    UNIQUE (id_inventario, id_producto);


-- ============================================================
-- 4. CREAR INVENTARIO DE PRESENTACIONES SELLADAS
-- ============================================================

CREATE TABLE inventario_presentaciones (
    id_inventario_presentacion INT AUTO_INCREMENT PRIMARY KEY,

    id_inventario INT NOT NULL,

    id_producto INT NOT NULL,

    id_presentacion INT NOT NULL,

    cantidad_sellada INT UNSIGNED NOT NULL DEFAULT 0,

    CONSTRAINT uq_inventario_presentacion
        UNIQUE (id_inventario, id_presentacion),

    CONSTRAINT chk_cantidad_sellada
        CHECK (cantidad_sellada >= 0),

    CONSTRAINT fk_inv_presentacion_inventario
        FOREIGN KEY (id_inventario, id_producto)
        REFERENCES inventario(id_inventario, id_producto),

    CONSTRAINT fk_inv_presentacion_producto
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto)
);


-- ============================================================
-- 5. MODIFICAR DETALLE DE COMPRA
-- ============================================================

ALTER TABLE detalle_compra
    ADD COLUMN id_presentacion INT NULL AFTER id_producto,

    ADD COLUMN factor_conversion INT UNSIGNED NULL
        AFTER id_presentacion;


-- Migrar las compras existentes a la presentación base.
-- Se conserva la cantidad y el precio histórico de cada compra.

UPDATE detalle_compra dc
INNER JOIN presentaciones_producto pp
    ON pp.id_producto = dc.id_producto
    AND pp.es_unidad_base = TRUE
SET
    dc.id_presentacion = pp.id_presentacion,
    dc.factor_conversion = pp.cantidad_base;


ALTER TABLE detalle_compra
    MODIFY id_presentacion INT NOT NULL,

    MODIFY factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,

    ADD COLUMN cantidad_base_solicitada BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            cantidad_solicitada * factor_conversion
        ) STORED,

    ADD COLUMN cantidad_base_recibida BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            cantidad_recibida * factor_conversion
        ) STORED,

    ADD INDEX idx_detalle_compra_presentacion (
        id_presentacion,
        id_producto
    ),

    ADD CONSTRAINT fk_detalle_compra_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto);


-- ============================================================
-- 6. MODIFICAR DETALLE DE VENTA
-- ============================================================

ALTER TABLE detalle_venta
    ADD COLUMN id_presentacion INT NULL AFTER id_producto,

    ADD COLUMN factor_conversion INT UNSIGNED NULL
        AFTER id_presentacion;


-- Las ventas anteriores se asignan a la presentación base.
-- El precio y la cantidad histórica no se modifican.

UPDATE detalle_venta dv
INNER JOIN presentaciones_producto pp
    ON pp.id_producto = dv.id_producto
    AND pp.es_unidad_base = TRUE
SET
    dv.id_presentacion = pp.id_presentacion,
    dv.factor_conversion = pp.cantidad_base;


ALTER TABLE detalle_venta
    MODIFY id_presentacion INT NOT NULL,

    MODIFY factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,

    ADD COLUMN cantidad_base BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            cantidad * factor_conversion
        ) STORED,

    ADD INDEX idx_detalle_venta_presentacion (
        id_presentacion,
        id_producto
    ),

    ADD CONSTRAINT fk_detalle_venta_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto);


-- ============================================================
-- 7. MODIFICAR DETALLE DE DEUDA
-- ============================================================

ALTER TABLE detalle_deuda
    ADD COLUMN id_presentacion INT NULL AFTER id_producto,

    ADD COLUMN factor_conversion INT UNSIGNED NULL
        AFTER id_presentacion;


-- Las deudas anteriores se asignan a la presentación base.

UPDATE detalle_deuda dd
INNER JOIN presentaciones_producto pp
    ON pp.id_producto = dd.id_producto
    AND pp.es_unidad_base = TRUE
SET
    dd.id_presentacion = pp.id_presentacion,
    dd.factor_conversion = pp.cantidad_base;


ALTER TABLE detalle_deuda
    MODIFY id_presentacion INT NOT NULL,

    MODIFY factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,

    ADD COLUMN cantidad_base BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            cantidad * factor_conversion
        ) STORED,

    ADD INDEX idx_detalle_deuda_presentacion (
        id_presentacion,
        id_producto
    ),

    ADD CONSTRAINT fk_detalle_deuda_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto);


-- ============================================================
-- 8. MODIFICAR MOVIMIENTOS DE INVENTARIO
-- ============================================================

-- Se agrega la presentación involucrada en el movimiento.
-- cantidad_presentacion representa el número de paquetes/unidades.
-- factor_conversion conserva el factor histórico.
-- tipo_stock identifica qué tipo de existencia se está moviendo.

ALTER TABLE movimientos_inventario
    MODIFY tipo ENUM(
        'entrada',
        'salida',
        'ajuste',
        'transferencia',
        'apertura'
    ),

    ADD COLUMN id_presentacion INT NULL
        AFTER id_producto,

    ADD COLUMN cantidad_presentacion INT UNSIGNED NULL
        AFTER cantidad,

    ADD COLUMN factor_conversion INT UNSIGNED NOT NULL DEFAULT 1
        AFTER cantidad_presentacion,

    ADD COLUMN tipo_stock ENUM(
        'suelto',
        'sellado',
        'conversion'
    ) NOT NULL DEFAULT 'suelto'
        AFTER factor_conversion;


-- Los movimientos anteriores se relacionan con la presentación base.
-- Se conserva cantidad como estaba y se toma factor 1.

UPDATE movimientos_inventario mi
INNER JOIN presentaciones_producto pp
    ON pp.id_producto = mi.id_producto
    AND pp.es_unidad_base = TRUE
SET
    mi.id_presentacion = pp.id_presentacion,
    mi.cantidad_presentacion = mi.cantidad,
    mi.factor_conversion = 1,
    mi.tipo_stock = 'suelto';


ALTER TABLE movimientos_inventario
    ADD INDEX idx_movimiento_presentacion (
        id_presentacion
    ),

    ADD CONSTRAINT fk_movimiento_presentacion
        FOREIGN KEY (id_presentacion)
        REFERENCES presentaciones_producto(id_presentacion);


-- ============================================================
-- 9. MODIFICAR DETALLE DE DEVOLUCIÓN DE COMPRA
-- ============================================================

ALTER TABLE detalle_devolucion_compra
    ADD COLUMN id_producto INT NULL
        AFTER id_detalle_compra,

    ADD COLUMN id_presentacion INT NULL
        AFTER id_producto,

    ADD COLUMN factor_conversion INT UNSIGNED NULL
        AFTER id_presentacion;


-- La devolución hereda la presentación y el factor histórico
-- del detalle de compra al que pertenece.

UPDATE detalle_devolucion_compra ddc
INNER JOIN detalle_compra dc
    ON dc.id_detalle_compra = ddc.id_detalle_compra
SET
    ddc.id_producto = dc.id_producto,
    ddc.id_presentacion = dc.id_presentacion,
    ddc.factor_conversion = dc.factor_conversion;


ALTER TABLE detalle_devolucion_compra
    MODIFY id_producto INT NOT NULL,

    MODIFY id_presentacion INT NOT NULL,

    MODIFY factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,

    ADD COLUMN cantidad_base BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            cantidad * factor_conversion
        ) STORED,

    ADD INDEX idx_devolucion_presentacion (
        id_presentacion,
        id_producto
    ),

    ADD CONSTRAINT fk_devolucion_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto);


-- ============================================================
-- 10. VERIFICACIÓN ANTES DE ELIMINAR COLUMNAS ANTIGUAS
-- ============================================================

-- Debe devolver 0 en todos los resultados.

SELECT
    'detalle_compra' AS tabla,
    COUNT(*) AS registros_sin_presentacion
FROM detalle_compra
WHERE id_presentacion IS NULL

UNION ALL

SELECT
    'detalle_venta',
    COUNT(*)
FROM detalle_venta
WHERE id_presentacion IS NULL

UNION ALL

SELECT
    'detalle_deuda',
    COUNT(*)
FROM detalle_deuda
WHERE id_presentacion IS NULL

UNION ALL

SELECT
    'detalle_devolucion_compra',
    COUNT(*)
FROM detalle_devolucion_compra
WHERE id_presentacion IS NULL;


-- Comprobar que todos los productos tienen presentación base.

SELECT
    p.id_producto,
    p.nombre
FROM productos p
LEFT JOIN presentaciones_producto pp
    ON pp.id_producto = p.id_producto
    AND pp.es_unidad_base = TRUE
WHERE pp.id_presentacion IS NULL;


-- ============================================================
-- 11. ELIMINAR COLUMNAS ANTIGUAS DE PRODUCTOS
-- ============================================================

-- Ejecutar esta sección únicamente después de comprobar
-- que la migración se realizó correctamente.

ALTER TABLE productos
    DROP INDEX codigo_barras,
    DROP COLUMN codigo_barras,
    DROP COLUMN imagen,
    DROP COLUMN precio_venta;


-- ============================================================
-- FIN DE LA MIGRACIÓN
-- ============================================================
