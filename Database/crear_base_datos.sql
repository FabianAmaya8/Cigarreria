-- ============================================================
-- CIGARRERÍA JJ — CREACIÓN COMPLETA DE LA BASE DE DATOS
-- MySQL 8.0.16 o superior (probado en MySQL 8.0.45)
-- ============================================================
--
-- SQL MAESTRO: crea desde cero la estructura actual y completa de
-- Cigarreria_JJ (36 tablas) con sus datos básicos. Es el único script
-- de creación del proyecto y debe coincidir siempre con los modelos
-- SQLAlchemy de Backend/app/models (los modelos no crean tablas).
--
-- Reemplaza y consolida (2026-12-07) los scripts anteriores:
--   - Crear base de datos.sql            (estructura original)
--   - Migracion DB presentaciones.sql    (productos y presentaciones)
--   - 01_bd_definitiva.sql               (estructura definitiva:
--     usuarios.debe_cambiar_contrasena, tres cajas, deudas con saldo,
--     abonos en pagos_venta, conceptos de cobro, terceros, libro mayor
--     idempotente, cierres por turno con arqueo por caja, envíos a
--     bolsillos y reglas de presentaciones)
--   - Script ventas.sql                  (ventas.vueltas)
--   - Script gastos.sql                  (gastos, libro_mayor 'gasto',
--                                         cierres_dia.total_gastos)
--   - Script conteo cierre.sql           (conteo físico también en el
--                                         cierre de mañana)
--
-- Para actualizar una base que ya existe NO se usa este archivo, sino
-- actualizar_produccion.sql.
--
-- SEGURIDAD: el script no borra nada. Si la base Cigarreria_JJ ya
-- existe, CREATE DATABASE falla y el cliente mysql se detiene antes
-- de crear cualquier tabla. Para recrear una base de pruebas, borrarla
-- antes manualmente (DROP DATABASE), con respaldo previo.
--
-- Ejecución:
--   mysql -u root -p < crear_base_datos.sql
--
-- No contiene vistas, procedimientos, funciones, triggers ni eventos:
-- la base actual no usa ninguno (toda la lógica está en el backend).
--
-- Convenciones:
--   - Las fechas (TIMESTAMP) se guardan en UTC. La aplicación fija la
--     zona de la sesión en UTC y calcula el día comercial en
--     America/Bogota.
--   - Los saldos de cajas solo los modifica el servicio de dinero del
--     backend, que escribe en libro_mayor en la misma transacción.
--   - Los nombres de las restricciones CHECK son únicos en toda la base.
-- ============================================================


-- ============================================================
-- 0. BASE DE DATOS Y SESIÓN
-- ============================================================

-- Los literales de los CHECK y los comentarios se guardan en utf8mb4,
-- sin importar la configuración del cliente.
SET NAMES utf8mb4;

-- Falla si la base ya existe: así nunca se sobrescribe una base con datos.
CREATE DATABASE Cigarreria_JJ
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE Cigarreria_JJ;

SET time_zone = '+00:00';


-- ============================================================
-- 1. CATÁLOGO
-- ============================================================

CREATE TABLE categorias (
    id_categoria INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,

    CONSTRAINT uq_categorias_nombre UNIQUE (nombre)
);


CREATE TABLE marcas (
    id_marca INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,
    id_categoria INT NULL,

    CONSTRAINT fk_marcas_categoria
        FOREIGN KEY (id_categoria)
        REFERENCES categorias(id_categoria)
);


CREATE TABLE productos (
    id_producto INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    id_marca INT NULL,
    stock_minimo INT DEFAULT 0,
    unidad_medida VARCHAR(50) NULL,
    activo BOOLEAN DEFAULT TRUE,

    CONSTRAINT fk_productos_marca
        FOREIGN KEY (id_marca)
        REFERENCES marcas(id_marca)
);


-- Cada producto tiene una presentación base (cantidad_base = 1) y
-- presentaciones superiores con su equivalencia en unidades base.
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

    -- Presentación inferior en la que se convierte al abrirse o
    -- descomponerse (mismo producto, menor cantidad_base, divisible).
    id_presentacion_destino INT NULL,
    apertura_automatica BOOLEAN NOT NULL DEFAULT FALSE,
    descomponer_al_recibir BOOLEAN NOT NULL DEFAULT FALSE,
    permite_armar_con_sueltas BOOLEAN NOT NULL DEFAULT FALSE,

    activo BOOLEAN NOT NULL DEFAULT TRUE,

    -- Garantiza una sola presentación base por producto.
    id_producto_base INT GENERATED ALWAYS AS (
        CASE WHEN es_unidad_base = TRUE THEN id_producto ELSE NULL END
    ) STORED,

    CONSTRAINT uq_presentacion_producto_nombre UNIQUE (id_producto, nombre),
    CONSTRAINT uq_presentacion_id_producto UNIQUE (id_presentacion, id_producto),
    CONSTRAINT uq_presentacion_codigo_barras UNIQUE (codigo_barras),
    CONSTRAINT uq_presentacion_base_producto UNIQUE (id_producto_base),

    CONSTRAINT fk_presentacion_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto),

    -- El destino debe pertenecer al mismo producto.
    CONSTRAINT fk_presentacion_destino
        FOREIGN KEY (id_presentacion_destino, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto),

    CONSTRAINT chk_presentacion_cantidad_base
        CHECK (cantidad_base > 0),

    CONSTRAINT chk_presentacion_base_sin_destino
        CHECK (es_unidad_base = FALSE OR id_presentacion_destino IS NULL),

    CONSTRAINT chk_presentacion_apertura_requiere_destino
        CHECK (apertura_automatica = FALSE OR id_presentacion_destino IS NOT NULL),

    CONSTRAINT chk_presentacion_descomponer_requiere_destino
        CHECK (descomponer_al_recibir = FALSE OR id_presentacion_destino IS NOT NULL)
);


-- ============================================================
-- 2. USUARIOS
-- ============================================================

CREATE TABLE roles (
    id_rol INT AUTO_INCREMENT PRIMARY KEY,
    nombre_rol VARCHAR(50) NULL
);


-- El correo es opcional; UNIQUE permite varios NULL.
CREATE TABLE usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    usuario VARCHAR(50) NOT NULL,
    contrasena VARCHAR(255) NOT NULL,
    correo VARCHAR(100) NULL,
    imagen VARCHAR(255) NULL,
    rol INT NULL DEFAULT 3,
    activo BOOLEAN DEFAULT TRUE,
    debe_cambiar_contrasena BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT uq_usuarios_usuario UNIQUE (usuario),
    CONSTRAINT uq_usuarios_correo UNIQUE (correo),

    CONSTRAINT fk_usuarios_rol
        FOREIGN KEY (rol)
        REFERENCES roles(id_rol)
);


-- Instalación de la app (o navegador) que usa el sistema (versión 26.12.100).
-- identificador: UUID que genera la instalación y envía en X-Id-Dispositivo.
-- Es informativo: nunca se usa para autorizar. Sin tokens de notificaciones push.
CREATE TABLE dispositivos (
    id_dispositivo INT AUTO_INCREMENT PRIMARY KEY,
    identificador CHAR(36) NOT NULL,
    plataforma ENUM('windows', 'linux', 'android', 'web', 'otra') NOT NULL,
    version_app VARCHAR(20) NULL,
    id_usuario_ultimo INT NULL,
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultima_actividad TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_dispositivos_identificador UNIQUE (identificador),

    CONSTRAINT fk_dispositivos_usuario
        FOREIGN KEY (id_usuario_ultimo)
        REFERENCES usuarios(id_usuario)
);


-- ============================================================
-- 3. INVENTARIO
-- ============================================================

CREATE TABLE almacenes (
    id_almacen INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    activo BOOLEAN DEFAULT TRUE
);


-- stock = unidades base sueltas del producto en el almacén.
CREATE TABLE inventario (
    id_inventario INT AUTO_INCREMENT PRIMARY KEY,
    id_almacen INT NULL,
    id_producto INT NULL,
    stock INT DEFAULT 0,

    CONSTRAINT uq_inventario_almacen_producto UNIQUE (id_almacen, id_producto),
    CONSTRAINT uq_inventario_id_producto UNIQUE (id_inventario, id_producto),

    CONSTRAINT fk_inventario_almacen
        FOREIGN KEY (id_almacen)
        REFERENCES almacenes(id_almacen),

    CONSTRAINT fk_inventario_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto)
);


-- Unidades selladas por presentación dentro de un inventario.
CREATE TABLE inventario_presentaciones (
    id_inventario_presentacion INT AUTO_INCREMENT PRIMARY KEY,
    id_inventario INT NOT NULL,
    id_producto INT NOT NULL,
    id_presentacion INT NOT NULL,
    cantidad_sellada INT UNSIGNED NOT NULL DEFAULT 0,

    CONSTRAINT uq_inventario_presentacion UNIQUE (id_inventario, id_presentacion),

    CONSTRAINT fk_inv_presentacion_inventario
        FOREIGN KEY (id_inventario, id_producto)
        REFERENCES inventario(id_inventario, id_producto),

    CONSTRAINT fk_inv_presentacion_producto
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto),

    CONSTRAINT chk_cantidad_sellada
        CHECK (cantidad_sellada >= 0)
);


-- ============================================================
-- 4. CAJAS Y MÉTODOS DE PAGO
-- ============================================================

-- Tres cajas contables independientes: Principal, Chance y Recargas.
-- Solo una caja con permite_negativo = TRUE puede quedar en negativo
-- (Principal, por transferencias contables de deudas; el backend
-- restringe la operación permitida).
CREATE TABLE cajas (
    id_caja INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    saldo_inicial DECIMAL(12,2) NOT NULL DEFAULT 0,
    saldo_actual DECIMAL(12,2) NOT NULL DEFAULT 0,
    permite_negativo BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN DEFAULT TRUE,

    CONSTRAINT chk_cajas_saldo_no_negativo
        CHECK (permite_negativo = TRUE OR saldo_actual >= 0)
);


-- Los métodos son informativos: no determinan la caja de destino.
CREATE TABLE metodos_pago (
    id_metodo INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    es_efectivo BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_metodos_pago_nombre UNIQUE (nombre)
);


-- ============================================================
-- 5. PROVEEDORES Y TERCEROS
-- ============================================================

-- id_caja_tercero = NULL: proveedor de productos.
-- id_caja_tercero = caja: tercero de Recargas o Chance (sin
-- productos asociados). Solo un tercero activo por caja.
CREATE TABLE proveedores (
    id_proveedor INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    nit VARCHAR(50) NULL,
    telefono VARCHAR(50) NULL,
    correo VARCHAR(100) NULL,
    direccion VARCHAR(150) NULL,
    ciudad VARCHAR(100) NULL,
    pais VARCHAR(100) NULL,
    observaciones TEXT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_creacion TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    id_caja_tercero INT NULL,

    -- Operaciones sin conexión (versión 26.12.100): clave única de la operación,
    -- dispositivo de origen y hora informativa del dispositivo (UTC).
    clave_operacion VARCHAR(100) NULL,
    id_dispositivo INT NULL,
    fecha_registro_dispositivo DATETIME NULL,

    id_caja_tercero_activo INT GENERATED ALWAYS AS (
        CASE WHEN activo = TRUE THEN id_caja_tercero ELSE NULL END
    ) STORED,

    CONSTRAINT uq_proveedores_tercero_activo UNIQUE (id_caja_tercero_activo),
    CONSTRAINT uq_proveedores_clave_operacion UNIQUE (clave_operacion),

    CONSTRAINT fk_proveedores_caja_tercero
        FOREIGN KEY (id_caja_tercero)
        REFERENCES cajas(id_caja),

    CONSTRAINT fk_proveedores_dispositivo
        FOREIGN KEY (id_dispositivo)
        REFERENCES dispositivos(id_dispositivo)
);


CREATE TABLE proveedores_productos (
    id_proveedor INT NOT NULL,
    id_producto INT NOT NULL,

    PRIMARY KEY (id_proveedor, id_producto),

    CONSTRAINT fk_prov_prod_proveedor
        FOREIGN KEY (id_proveedor)
        REFERENCES proveedores(id_proveedor),

    CONSTRAINT fk_prov_prod_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto)
);


-- ============================================================
-- 6. COMPRAS
-- ============================================================

CREATE TABLE compras (
    id_compra INT AUTO_INCREMENT PRIMARY KEY,
    id_proveedor INT NULL,
    fecha_pedido TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_recepcion TIMESTAMP NULL,
    fecha_entrega TIMESTAMP NULL,
    numero_factura VARCHAR(100) NULL,
    archivo_factura VARCHAR(255) NULL,
    estado_pedido ENUM('pendiente', 'cancelada', 'completada')
        NOT NULL DEFAULT 'pendiente',
    estado_recepcion ENUM('pendiente', 'parcial', 'completa')
        NOT NULL DEFAULT 'pendiente',
    estado_pago ENUM('pendiente', 'parcial', 'pagada', 'credito')
        NOT NULL DEFAULT 'pendiente',
    total DECIMAL(12,2) NULL,
    observaciones TEXT,

    -- Operaciones sin conexión (versión 26.12.100): clave única de la operación,
    -- dispositivo de origen y hora informativa del dispositivo (UTC).
    clave_operacion VARCHAR(100) NULL,
    id_dispositivo INT NULL,
    fecha_registro_dispositivo DATETIME NULL,

    INDEX idx_compras_fecha_pedido (fecha_pedido),
    INDEX idx_compras_estado_pago (estado_pago),

    CONSTRAINT uq_compras_clave_operacion UNIQUE (clave_operacion),

    CONSTRAINT fk_compras_proveedor
        FOREIGN KEY (id_proveedor)
        REFERENCES proveedores(id_proveedor),

    CONSTRAINT fk_compras_dispositivo
        FOREIGN KEY (id_dispositivo)
        REFERENCES dispositivos(id_dispositivo)
);


CREATE TABLE detalle_compra (
    id_detalle_compra INT AUTO_INCREMENT PRIMARY KEY,
    id_compra INT NULL,
    id_producto INT NULL,
    id_presentacion INT NOT NULL,
    factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,
    cantidad_solicitada INT NOT NULL,
    cantidad_recibida INT NOT NULL DEFAULT 0,
    precio_pedido DECIMAL(12,2) NOT NULL,
    precio_recibido DECIMAL(12,2) NULL,
    estado ENUM('pendiente', 'parcial', 'completo', 'no_recibido')
        NOT NULL DEFAULT 'pendiente',

    subtotal_pedido DECIMAL(12,2) GENERATED ALWAYS AS (
        cantidad_solicitada * precio_pedido
    ) STORED,

    subtotal_recibido DECIMAL(12,2) GENERATED ALWAYS AS (
        cantidad_recibida * COALESCE(precio_recibido, precio_pedido)
    ) STORED,

    cantidad_base_solicitada BIGINT UNSIGNED GENERATED ALWAYS AS (
        cantidad_solicitada * factor_conversion
    ) STORED,

    cantidad_base_recibida BIGINT UNSIGNED GENERATED ALWAYS AS (
        cantidad_recibida * factor_conversion
    ) STORED,

    INDEX idx_detalle_compra_producto (id_producto),
    INDEX idx_detalle_compra_presentacion (id_presentacion, id_producto),

    CONSTRAINT fk_detalle_compra_compra
        FOREIGN KEY (id_compra)
        REFERENCES compras(id_compra)
        ON DELETE CASCADE,

    CONSTRAINT fk_detalle_compra_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto),

    CONSTRAINT fk_detalle_compra_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto)
);


-- ============================================================
-- 7. VENTAS
-- ============================================================

-- total = total neto general (productos + adicionales + recargas
-- + chance). clave_operacion evita registrar dos veces la misma
-- mesa del POS.
CREATE TABLE ventas (
    id_venta INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NULL,
    fecha_venta TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    total DECIMAL(12,2) NOT NULL DEFAULT 0,
    -- Vueltas entregadas, también cuando salen del mismo método con que
    -- se pagó. Lo recibido del cliente = total + vueltas.
    vueltas DECIMAL(12,2) NOT NULL DEFAULT 0
        COMMENT 'Vueltas entregadas al cliente (informativo; el efectivo usa pagos_venta)',
    estado ENUM('pendiente', 'pagada', 'cancelada', 'fiada') NULL,
    observaciones TEXT,
    clave_operacion VARCHAR(100) NULL,

    CONSTRAINT uq_ventas_clave_operacion UNIQUE (clave_operacion),

    INDEX idx_ventas_fecha (fecha_venta),

    CONSTRAINT fk_ventas_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT chk_ventas_total
        CHECK (total >= 0),

    CONSTRAINT chk_ventas_vueltas
        CHECK (vueltas >= 0)
);


CREATE TABLE detalle_venta (
    id_detalle_venta INT AUTO_INCREMENT PRIMARY KEY,
    id_venta INT NULL,
    id_producto INT NULL,
    id_presentacion INT NOT NULL,
    factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,
    cantidad INT NOT NULL,
    precio_unitario DECIMAL(12,2) NOT NULL,

    subtotal DECIMAL(12,2) GENERATED ALWAYS AS (
        cantidad * precio_unitario
    ) STORED,

    cantidad_base BIGINT UNSIGNED GENERATED ALWAYS AS (
        cantidad * factor_conversion
    ) STORED,

    INDEX idx_detalle_venta_presentacion (id_presentacion, id_producto),

    CONSTRAINT fk_detalle_venta_venta
        FOREIGN KEY (id_venta)
        REFERENCES ventas(id_venta)
        ON DELETE CASCADE,

    CONSTRAINT fk_detalle_venta_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto),

    CONSTRAINT fk_detalle_venta_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto)
);


-- ============================================================
-- 8. DEUDAS
-- ============================================================

-- id_usuario = cliente deudor.
-- id_usuario_registro = usuario del sistema que registró la deuda.
-- total = total original (nunca cambia); saldo = pendiente.
CREATE TABLE deudas (
    id_deuda INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NULL,
    id_usuario_registro INT NULL,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    total DECIMAL(12,2) NOT NULL,
    saldo DECIMAL(12,2) NOT NULL,
    estado ENUM('pendiente', 'pagada', 'parcial') NOT NULL DEFAULT 'pendiente',
    observaciones TEXT,
    clave_operacion VARCHAR(100) NULL,

    CONSTRAINT uq_deudas_clave_operacion UNIQUE (clave_operacion),

    INDEX idx_deudas_estado (estado),

    CONSTRAINT fk_deudas_cliente
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT fk_deudas_usuario_registro
        FOREIGN KEY (id_usuario_registro)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT chk_deudas_total
        CHECK (total > 0),

    CONSTRAINT chk_deudas_saldo_rango
        CHECK (saldo >= 0 AND saldo <= total),

    CONSTRAINT chk_deudas_estado_saldo
        CHECK (
            (estado = 'pendiente' AND saldo = total)
            OR (estado = 'parcial' AND saldo > 0 AND saldo < total)
            OR (estado = 'pagada' AND saldo = 0)
        )
);


CREATE TABLE detalle_deuda (
    id_detalle_deuda INT AUTO_INCREMENT PRIMARY KEY,
    id_deuda INT NULL,
    id_producto INT NULL,
    id_presentacion INT NOT NULL,
    factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,
    cantidad INT NOT NULL,
    precio_unitario DECIMAL(12,2) NOT NULL,

    subtotal DECIMAL(12,2) GENERATED ALWAYS AS (
        cantidad * precio_unitario
    ) STORED,

    cantidad_base BIGINT UNSIGNED GENERATED ALWAYS AS (
        cantidad * factor_conversion
    ) STORED,

    INDEX idx_detalle_deuda_presentacion (id_presentacion, id_producto),

    CONSTRAINT fk_detalle_deuda_deuda
        FOREIGN KEY (id_deuda)
        REFERENCES deudas(id_deuda)
        ON DELETE CASCADE,

    CONSTRAINT fk_detalle_deuda_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto),

    CONSTRAINT fk_detalle_deuda_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto)
);


-- ============================================================
-- 9. PAGOS (VENTAS Y ABONOS) Y CONCEPTOS DE COBRO
-- ============================================================

-- Registro informativo por método de pago, de ventas o de abonos
-- (exactamente uno de los dos).
-- tipo = 'pago': dinero recibido por ese método (neto si las vueltas
--                 salieron del mismo método).
-- tipo = 'vuelto': vueltas en efectivo entregadas cuando el pago se
--                 recibió por otro método.
CREATE TABLE pagos_venta (
    id_pago INT AUTO_INCREMENT PRIMARY KEY,
    id_venta INT NULL,
    id_deuda INT NULL,
    id_metodo INT NOT NULL,
    tipo ENUM('pago', 'vuelto') NOT NULL DEFAULT 'pago',
    monto DECIMAL(12,2) NOT NULL,
    id_usuario INT NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    observaciones TEXT,

    INDEX idx_pagos_venta_fecha (fecha),

    CONSTRAINT fk_pagos_venta_venta
        FOREIGN KEY (id_venta)
        REFERENCES ventas(id_venta),

    CONSTRAINT fk_pagos_venta_deuda
        FOREIGN KEY (id_deuda)
        REFERENCES deudas(id_deuda),

    CONSTRAINT fk_pagos_venta_metodo
        FOREIGN KEY (id_metodo)
        REFERENCES metodos_pago(id_metodo),

    CONSTRAINT fk_pagos_venta_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT chk_pagos_venta_monto
        CHECK (monto > 0),

    CONSTRAINT chk_pagos_venta_origen
        CHECK ((id_venta IS NULL) <> (id_deuda IS NULL))
);


-- Recargas, chance y adicionales de una venta o deuda (no son
-- productos y no generan inventario). id_caja = caja del concepto.
CREATE TABLE conceptos_cobro (
    id_concepto INT AUTO_INCREMENT PRIMARY KEY,
    id_venta INT NULL,
    id_deuda INT NULL,
    tipo ENUM('recarga', 'chance', 'adicional') NOT NULL,
    id_caja INT NOT NULL,
    descripcion VARCHAR(255) NULL,
    valor DECIMAL(12,2) NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_conceptos_cobro_caja_fecha (id_caja, fecha),

    CONSTRAINT fk_conceptos_cobro_venta
        FOREIGN KEY (id_venta)
        REFERENCES ventas(id_venta),

    CONSTRAINT fk_conceptos_cobro_deuda
        FOREIGN KEY (id_deuda)
        REFERENCES deudas(id_deuda),

    CONSTRAINT fk_conceptos_cobro_caja
        FOREIGN KEY (id_caja)
        REFERENCES cajas(id_caja),

    CONSTRAINT chk_conceptos_cobro_valor
        CHECK (valor > 0),

    CONSTRAINT chk_conceptos_cobro_origen
        CHECK ((id_venta IS NULL) <> (id_deuda IS NULL))
);


-- ============================================================
-- 10. MOVIMIENTOS DE INVENTARIO
-- ============================================================

CREATE TABLE movimientos_inventario (
    id_movimiento INT AUTO_INCREMENT PRIMARY KEY,
    id_producto INT NULL,
    id_presentacion INT NULL,
    id_detalle_compra INT NULL,
    tipo ENUM(
        'entrada',
        'salida',
        'ajuste',
        'transferencia',
        'apertura',
        'consumo_propio'
    ) NULL,
    cantidad INT NOT NULL,
    cantidad_presentacion INT UNSIGNED NULL,
    factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,
    tipo_stock ENUM('suelto', 'sellado', 'conversion') NOT NULL DEFAULT 'suelto',

    -- Apertura o descomposición: presentación resultante y cantidad.
    id_presentacion_destino INT NULL,
    cantidad_destino INT UNSIGNED NULL,

    id_almacen_origen INT NULL,
    id_almacen_destino INT NULL,
    motivo TEXT,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    id_usuario INT NULL,

    INDEX idx_movimientos_inventario_detalle (id_detalle_compra),
    INDEX idx_movimiento_presentacion (id_presentacion),

    CONSTRAINT fk_movimiento_producto
        FOREIGN KEY (id_producto)
        REFERENCES productos(id_producto),

    CONSTRAINT fk_movimiento_presentacion
        FOREIGN KEY (id_presentacion)
        REFERENCES presentaciones_producto(id_presentacion),

    CONSTRAINT fk_movimiento_presentacion_destino
        FOREIGN KEY (id_presentacion_destino)
        REFERENCES presentaciones_producto(id_presentacion),

    CONSTRAINT fk_movimiento_detalle_compra
        FOREIGN KEY (id_detalle_compra)
        REFERENCES detalle_compra(id_detalle_compra),

    CONSTRAINT fk_movimiento_almacen_origen
        FOREIGN KEY (id_almacen_origen)
        REFERENCES almacenes(id_almacen),

    CONSTRAINT fk_movimiento_almacen_destino
        FOREIGN KEY (id_almacen_destino)
        REFERENCES almacenes(id_almacen),

    CONSTRAINT fk_movimiento_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);


-- ============================================================
-- 11. LOGS
-- ============================================================

CREATE TABLE logs (
    id_log INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NULL,
    accion VARCHAR(100) NULL,
    tabla_afectada VARCHAR(100) NULL,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    descripcion TEXT,

    CONSTRAINT fk_logs_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);


-- ============================================================
-- 12. BOLSILLOS
-- ============================================================

CREATE TABLE bolsillos (
    id_bolsillo INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,
    saldo_actual DECIMAL(12,2) NOT NULL DEFAULT 0,
    activo BOOLEAN DEFAULT TRUE,
    fecha_creacion TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE bolsillo_movimientos (
    id_movimiento INT AUTO_INCREMENT PRIMARY KEY,
    id_bolsillo INT NOT NULL,
    id_caja INT NOT NULL,
    id_usuario INT NOT NULL,
    tipo ENUM('entrada', 'salida', 'pago') NOT NULL,
    monto DECIMAL(12,2) NOT NULL,
    motivo VARCHAR(255) NULL,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_bolsillo_mov_bolsillo
        FOREIGN KEY (id_bolsillo)
        REFERENCES bolsillos(id_bolsillo)
        ON DELETE CASCADE,

    CONSTRAINT fk_bolsillo_mov_caja
        FOREIGN KEY (id_caja)
        REFERENCES cajas(id_caja),

    CONSTRAINT fk_bolsillo_mov_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);


-- ============================================================
-- 13. PAGOS DE COMPRAS
-- ============================================================

CREATE TABLE pagos_compra (
    id_pago_compra INT AUTO_INCREMENT PRIMARY KEY,
    id_compra INT NOT NULL,
    id_usuario INT NOT NULL,
    fecha_pago TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    monto DECIMAL(12,2) NOT NULL,
    estado ENUM('registrado', 'anulado') NOT NULL DEFAULT 'registrado',
    observaciones TEXT,

    INDEX idx_pagos_compra_fecha (fecha_pago),

    CONSTRAINT fk_pagos_compra_compra
        FOREIGN KEY (id_compra)
        REFERENCES compras(id_compra),

    CONSTRAINT fk_pagos_compra_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);


CREATE TABLE pago_origen (
    id_pago_origen INT AUTO_INCREMENT PRIMARY KEY,
    id_pago_compra INT NOT NULL,
    tipo_origen ENUM('caja', 'bolsillo') NOT NULL,
    id_origen INT NOT NULL,
    monto DECIMAL(12,2) NOT NULL,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    observaciones TEXT,

    CONSTRAINT fk_pago_origen_pago
        FOREIGN KEY (id_pago_compra)
        REFERENCES pagos_compra(id_pago_compra)
        ON DELETE CASCADE
);


-- ============================================================
-- 14. LIBRO MAYOR
-- ============================================================

-- Registro permanente de todo movimiento de dinero.
-- Cada fila mueve "monto" desde (origen_tipo, origen_id) hacia
-- (destino_tipo, destino_id). Tipos de extremo usados por el backend:
-- 'caja', 'externo', 'proveedor', 'bolsillo', 'disponible_bolsillos',
-- 'ajuste'.
-- Saldo de una caja = SUM(entradas activas) - SUM(salidas activas).
-- naturaleza = 'contable': transferencia registrada sin traslado
-- físico (transferencias por deuda).
-- clave_operacion: evita duplicados por reintentos.
-- id_movimiento_revertido: las correcciones se hacen con un
-- movimiento inverso; nunca se borra el historial.
CREATE TABLE libro_mayor (
    id_movimiento BIGINT AUTO_INCREMENT PRIMARY KEY,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    tipo_movimiento ENUM(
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
    ) NOT NULL,
    naturaleza ENUM('fisica', 'contable') NOT NULL DEFAULT 'fisica',
    origen_tipo VARCHAR(50) NOT NULL,
    origen_id INT NULL,
    destino_tipo VARCHAR(50) NOT NULL,
    destino_id INT NULL,
    monto DECIMAL(12,2) NOT NULL,
    id_usuario INT NOT NULL,
    id_compra INT NULL,
    id_pago_compra INT NULL,
    referencia_tipo VARCHAR(50) NULL,
    referencia_id INT NULL,
    concepto VARCHAR(255) NULL,
    observaciones TEXT,
    estado ENUM('activo', 'anulado') NOT NULL DEFAULT 'activo',
    clave_operacion VARCHAR(100) NULL,
    id_movimiento_revertido BIGINT NULL,

    CONSTRAINT uq_libro_mayor_clave_operacion UNIQUE (clave_operacion),
    CONSTRAINT uq_libro_mayor_revertido UNIQUE (id_movimiento_revertido),

    INDEX idx_libro_mayor_fecha (fecha),
    INDEX idx_libro_mayor_tipo (tipo_movimiento),
    INDEX idx_libro_mayor_origen (origen_tipo, origen_id),
    INDEX idx_libro_mayor_destino (destino_tipo, destino_id),
    INDEX idx_libro_mayor_referencia (referencia_tipo, referencia_id),

    CONSTRAINT fk_libro_mayor_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT fk_libro_mayor_compra
        FOREIGN KEY (id_compra)
        REFERENCES compras(id_compra),

    CONSTRAINT fk_libro_mayor_pago_compra
        FOREIGN KEY (id_pago_compra)
        REFERENCES pagos_compra(id_pago_compra),

    CONSTRAINT fk_libro_mayor_revertido
        FOREIGN KEY (id_movimiento_revertido)
        REFERENCES libro_mayor(id_movimiento),

    CONSTRAINT chk_libro_mayor_monto
        CHECK (monto > 0)
);


-- ============================================================
-- 15. CIERRES POR TURNO
-- ============================================================

-- Cabecera de cada cierre (mañana o noche). Varios cierres por día
-- comercial. Encadenados: cada cierre apunta al anterior (único) y
-- solo puede existir un primer cierre.
-- id_movimiento_hasta: último movimiento del libro mayor incluido.
-- Efectivo: estimado = inicial + entradas - salidas (en efectivo).
-- El conteo físico es opcional, por caja, informativo y se permite en
-- ambos turnos. efectivo_contado_total y diferencia_efectivo solo se
-- llenan cuando se cuentan las tres cajas:
-- diferencia_efectivo = efectivo_contado_total - efectivo_estimado.
-- El envío a bolsillos y cantidad_a_dejar son solo del turno de noche.
CREATE TABLE cierres_dia (
    id_cierre INT AUTO_INCREMENT PRIMARY KEY,
    turno ENUM('manana', 'noche') NOT NULL,
    fecha DATE NOT NULL,
    periodo_desde TIMESTAMP NULL,
    periodo_hasta TIMESTAMP NOT NULL,
    id_movimiento_hasta BIGINT NULL,
    id_cierre_anterior INT NULL,

    total_ventas DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_abonos DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_gastos DECIMAL(12,2) NOT NULL DEFAULT 0
        COMMENT 'Gastos vigentes del turno (salidas de Principal tipo gasto)',

    cantidad_a_dejar DECIMAL(12,2) NULL,
    total_enviado_bolsillos DECIMAL(12,2) NOT NULL DEFAULT 0,

    efectivo_inicial DECIMAL(12,2) NOT NULL DEFAULT 0,
    entradas_efectivo DECIMAL(12,2) NOT NULL DEFAULT 0,
    salidas_efectivo DECIMAL(12,2) NOT NULL DEFAULT 0,
    efectivo_estimado DECIMAL(12,2) NOT NULL DEFAULT 0,
    efectivo_contado_total DECIMAL(12,2) NULL,
    diferencia_efectivo DECIMAL(12,2) NULL,

    id_usuario INT NOT NULL,
    fecha_cierre TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    observaciones TEXT,

    marca_primer_cierre TINYINT GENERATED ALWAYS AS (
        CASE WHEN id_cierre_anterior IS NULL THEN 1 ELSE NULL END
    ) STORED,

    CONSTRAINT uq_cierres_dia_anterior UNIQUE (id_cierre_anterior),
    CONSTRAINT uq_cierres_dia_primer_cierre UNIQUE (marca_primer_cierre),

    INDEX idx_cierres_dia_fecha_turno (fecha, turno),

    CONSTRAINT fk_cierres_dia_anterior
        FOREIGN KEY (id_cierre_anterior)
        REFERENCES cierres_dia(id_cierre),

    CONSTRAINT fk_cierres_dia_movimiento_hasta
        FOREIGN KEY (id_movimiento_hasta)
        REFERENCES libro_mayor(id_movimiento),

    CONSTRAINT fk_cierres_dia_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CONSTRAINT chk_cierres_dia_envio
        CHECK (total_enviado_bolsillos >= 0),

    CONSTRAINT chk_cierres_dia_gastos
        CHECK (total_gastos >= 0),

    CONSTRAINT chk_cierres_dia_manana
        CHECK (
            turno = 'noche'
            OR (
                total_enviado_bolsillos = 0
                AND cantidad_a_dejar IS NULL
            )
        ),

    CONSTRAINT chk_cierres_dia_conteo
        CHECK ((efectivo_contado_total IS NULL) = (diferencia_efectivo IS NULL))
);


-- Detalle por caja de cada cierre (tres filas por cierre).
-- saldo_cierre = saldo contable teórico al cierre.
-- saldo_final = saldo con el que continúa la caja.
-- efectivo_contado = efectivo físico contado (opcional, informativo;
-- no se compara con el saldo contable).
CREATE TABLE arqueos_caja (
    id_arqueo INT AUTO_INCREMENT PRIMARY KEY,
    id_cierre INT NOT NULL,
    id_caja INT NOT NULL,
    saldo_apertura DECIMAL(12,2) NOT NULL,
    entradas DECIMAL(12,2) NOT NULL DEFAULT 0,
    salidas DECIMAL(12,2) NOT NULL DEFAULT 0,
    saldo_cierre DECIMAL(12,2) NOT NULL,
    enviado_bolsillos DECIMAL(12,2) NOT NULL DEFAULT 0,
    saldo_final DECIMAL(12,2) NOT NULL,
    efectivo_contado DECIMAL(12,2) NULL,
    observaciones TEXT,

    CONSTRAINT uq_arqueos_caja_cierre_caja UNIQUE (id_cierre, id_caja),

    CONSTRAINT fk_arqueos_caja_cierre
        FOREIGN KEY (id_cierre)
        REFERENCES cierres_dia(id_cierre),

    CONSTRAINT fk_arqueos_caja_caja
        FOREIGN KEY (id_caja)
        REFERENCES cajas(id_caja),

    CONSTRAINT chk_arqueos_caja_montos
        CHECK (
            entradas >= 0
            AND salidas >= 0
            AND enviado_bolsillos >= 0
            AND (efectivo_contado IS NULL OR efectivo_contado >= 0)
        ),

    CONSTRAINT chk_arqueos_caja_continuidad
        CHECK (
            saldo_cierre = saldo_apertura + entradas - salidas
            AND saldo_final = saldo_cierre - enviado_bolsillos
        )
);


-- Composición por método de pago del periodo de cada cierre
-- (ventas y abonos). total = total_recibido - total_vueltas.
CREATE TABLE cierre_metodos_pago (
    id_detalle INT AUTO_INCREMENT PRIMARY KEY,
    id_cierre INT NOT NULL,
    id_metodo_pago INT NOT NULL,
    total_recibido DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_vueltas DECIMAL(12,2) NOT NULL DEFAULT 0,
    total DECIMAL(12,2) NOT NULL,

    CONSTRAINT uq_cierre_metodos_pago UNIQUE (id_cierre, id_metodo_pago),

    CONSTRAINT fk_cierre_metodos_pago_cierre
        FOREIGN KEY (id_cierre)
        REFERENCES cierres_dia(id_cierre),

    CONSTRAINT fk_cierre_metodos_pago_metodo
        FOREIGN KEY (id_metodo_pago)
        REFERENCES metodos_pago(id_metodo),

    CONSTRAINT chk_cierre_metodos_pago_total
        CHECK (total = total_recibido - total_vueltas)
);


-- ============================================================
-- 16. COMPENSACIONES
-- ============================================================

CREATE TABLE compensaciones (
    id_compensacion INT AUTO_INCREMENT PRIMARY KEY,
    id_caja INT NOT NULL,
    id_bolsillo INT NOT NULL,
    id_compra INT NULL,
    id_pago_compra INT NULL,
    monto_original DECIMAL(12,2) NOT NULL,
    monto_compensado DECIMAL(12,2) NOT NULL DEFAULT 0,

    monto_pendiente DECIMAL(12,2) GENERATED ALWAYS AS (
        monto_original - monto_compensado
    ) STORED,

    estado ENUM('pendiente', 'parcial', 'compensada', 'anulada')
        NOT NULL DEFAULT 'pendiente',
    fecha_creacion TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_ultima_compensacion TIMESTAMP NULL,
    id_usuario INT NOT NULL,
    observaciones TEXT,

    INDEX idx_compensaciones_estado (estado),

    CONSTRAINT fk_compensaciones_caja
        FOREIGN KEY (id_caja)
        REFERENCES cajas(id_caja),

    CONSTRAINT fk_compensaciones_bolsillo
        FOREIGN KEY (id_bolsillo)
        REFERENCES bolsillos(id_bolsillo),

    CONSTRAINT fk_compensaciones_compra
        FOREIGN KEY (id_compra)
        REFERENCES compras(id_compra),

    CONSTRAINT fk_compensaciones_pago_compra
        FOREIGN KEY (id_pago_compra)
        REFERENCES pagos_compra(id_pago_compra),

    CONSTRAINT fk_compensaciones_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);


-- ============================================================
-- 17. DEVOLUCIONES DE COMPRA
-- ============================================================

CREATE TABLE devoluciones_compra (
    id_devolucion INT AUTO_INCREMENT PRIMARY KEY,
    id_compra INT NOT NULL,
    id_usuario INT NOT NULL,
    fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    estado ENUM('registrada', 'reclamada', 'aceptada', 'rechazada', 'cerrada')
        NOT NULL DEFAULT 'registrada',
    observaciones TEXT,

    CONSTRAINT fk_devoluciones_compra_compra
        FOREIGN KEY (id_compra)
        REFERENCES compras(id_compra),

    CONSTRAINT fk_devoluciones_compra_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);


CREATE TABLE detalle_devolucion_compra (
    id_detalle_devolucion INT AUTO_INCREMENT PRIMARY KEY,
    id_devolucion INT NOT NULL,
    id_detalle_compra INT NOT NULL,
    id_producto INT NOT NULL,
    id_presentacion INT NOT NULL,
    factor_conversion INT UNSIGNED NOT NULL DEFAULT 1,
    cantidad INT NOT NULL,
    motivo VARCHAR(255) NULL,

    cantidad_base BIGINT UNSIGNED GENERATED ALWAYS AS (
        cantidad * factor_conversion
    ) STORED,

    INDEX idx_devolucion_presentacion (id_presentacion, id_producto),

    CONSTRAINT fk_detalle_devolucion_devolucion
        FOREIGN KEY (id_devolucion)
        REFERENCES devoluciones_compra(id_devolucion)
        ON DELETE CASCADE,

    CONSTRAINT fk_detalle_devolucion_detalle_compra
        FOREIGN KEY (id_detalle_compra)
        REFERENCES detalle_compra(id_detalle_compra),

    CONSTRAINT fk_devolucion_presentacion
        FOREIGN KEY (id_presentacion, id_producto)
        REFERENCES presentaciones_producto(id_presentacion, id_producto)
);


-- ============================================================
-- 18. GASTOS
-- ============================================================

-- Gastos pagados con dinero de la caja Principal (almuerzo,
-- empanadas...). Cada gasto apunta a su salida en el libro mayor y,
-- si se anula, al movimiento inverso. Con un método de efectivo
-- también resta del efectivo estimado del turno.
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


-- ============================================================
-- 19. DATOS BÁSICOS
-- ============================================================

INSERT INTO roles (id_rol, nombre_rol) VALUES
    (1, 'Admin'),
    (2, 'Vendedor'),
    (3, 'Cliente');


INSERT INTO almacenes (id_almacen, nombre, activo) VALUES
    (1, 'Bodega', TRUE),
    (2, 'Vitrinas', TRUE);


-- Los ids se conservan: el backend usa 1 = Principal, 2 = Chance,
-- 3 = Recargas. Se mantiene el nombre existente 'Chanse'.
INSERT INTO cajas (id_caja, nombre, permite_negativo, activo) VALUES
    (1, 'Caja Principal', TRUE, TRUE),
    (2, 'Chanse', FALSE, TRUE),
    (3, 'Recargas', FALSE, TRUE);


INSERT INTO metodos_pago (id_metodo, nombre, es_efectivo) VALUES
    (1, 'Efectivo', TRUE),
    (2, 'Tarjeta', FALSE),
    (3, 'Daviplata', FALSE),
    (4, 'Nequi', FALSE);


-- Proveedor interno para listas de compra y compras en diferentes
-- establecimientos.
-- Condicional: si el script se ejecutara por error sobre una base ya
-- existente (cliente con --force), no se duplica.
INSERT INTO proveedores (nombre, observaciones, activo)
SELECT
    'YO',
    'Proveedor interno utilizado para listas de compra y compras realizadas en diferentes establecimientos.',
    TRUE
WHERE NOT EXISTS (SELECT 1 FROM proveedores WHERE nombre = 'YO');


-- ============================================================
-- FIN DEL SCRIPT
-- Pasos manuales siguientes (no incluidos a propósito):
--   1. Crear el usuario administrador inicial (rol 1). La contraseña
--      se guarda con hash bcrypt; no se versionan credenciales.
--   2. Registrar los terceros de Recargas (caja 3) y Chance (caja 2)
--      como proveedores con id_caja_tercero.
-- ============================================================
