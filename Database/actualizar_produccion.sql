-- ============================================================
-- CIGARRERÍA JJ — ACTUALIZACIÓN DE LA BASE DE PRODUCCIÓN
-- MySQL 8.0.16 o superior (probado en MySQL 8.0.45)
-- ============================================================
--
-- Lleva una base existente con la estructura definitiva del
-- 2026-11-28 (01_bd_definitiva.sql) a la estructura actual, igual a
-- crear_base_datos.sql. Reúne los cambios pendientes de:
--
--   1. Script ventas.sql (2026-12-05)
--      ventas.vueltas + chk_ventas_vueltas, y recuperación de las
--      vueltas de ventas anteriores desde pagos_venta (filas 'vuelto').
--   2. Script gastos.sql (2026-12-05)
--      libro_mayor.tipo_movimiento admite 'gasto', tabla gastos y
--      cierres_dia.total_gastos + chk_cierres_dia_gastos.
--   3. Script conteo cierre.sql (2026-12-05)
--      chk_cierres_dia_manana deja de exigir efectivo_contado_total
--      IS NULL: conteo físico también en el cierre de mañana.
--
-- No hay más cambios pendientes: los modelos del backend solo se
-- modificaron en esos tres puntos desde el 2026-11-28.
--
-- GARANTÍAS
--   - Idempotente: cada cambio se aplica solo si falta. Ejecutarlo dos
--     veces no duplica columnas, tablas, índices ni restricciones.
--   - No borra ni modifica datos existentes. La única escritura de
--     datos es llenar la columna NUEVA ventas.vueltas, y solo en la
--     misma ejecución en que se crea la columna.
--   - Se detiene sin cambiar nada si la base no es Cigarreria_JJ o si
--     no tiene la estructura definitiva de partida.
--
-- ANTES DE EJECUTAR
--   1. Respaldo completo de producción:
--        mysqldump -u root -p --single-transaction --routines \
--          --triggers Cigarreria_JJ > respaldo_antes_actualizacion.sql
--   2. Detener el backend (o hacerlo fuera del horario de venta): los
--      ALTER TABLE bloquean brevemente ventas, libro_mayor y
--      cierres_dia.
--   3. Ejecutar sin --force, para que el cliente se detenga ante
--      cualquier error:
--        mysql -u root -p < actualizar_produccion.sql
--   4. Revisar el resultado de la sección de verificación (al final).
--
-- Nota: en MySQL cada ALTER/CREATE TABLE se confirma por sí solo; no
-- es posible deshacer el script completo con ROLLBACK. Si algo falla
-- a mitad, se puede corregir y volver a ejecutar: lo ya aplicado se
-- omite.
-- ============================================================

SET NAMES utf8mb4;

USE Cigarreria_JJ;

-- Servidor y base de destino (comprobación visual).
SELECT @@hostname AS servidor, DATABASE() AS base_de_datos, VERSION() AS version_mysql;


-- ============================================================
-- 0. PROCEDIMIENTOS TEMPORALES
-- ============================================================
-- Se eliminan al final. Solo leen information_schema y ejecutan los
-- ALTER que faltan.

DROP PROCEDURE IF EXISTS _act_ejecutar;
DROP PROCEDURE IF EXISTS _act_comprobar_base;
DROP PROCEDURE IF EXISTS _act_aplicar;

DELIMITER $$

-- Ejecuta una sentencia SQL dinámica.
CREATE PROCEDURE _act_ejecutar(IN sentencia TEXT)
BEGIN
    SET @_act_sql = sentencia;
    PREPARE _act_stmt FROM @_act_sql;
    EXECUTE _act_stmt;
    DEALLOCATE PREPARE _act_stmt;
END$$


-- Verifica que la base sea la correcta y tenga la estructura
-- definitiva de partida. No modifica nada.
CREATE PROCEDURE _act_comprobar_base()
BEGIN
    DECLARE faltantes INT DEFAULT 0;
    DECLARE tipo_libro TEXT DEFAULT NULL;

    IF DATABASE() IS NULL OR DATABASE() <> 'Cigarreria_JJ' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Base de destino incorrecta: se esperaba Cigarreria_JJ. No se aplicó ningún cambio.';
    END IF;

    -- Marcadores de la estructura definitiva (2026-11-28).
    SELECT 6 - COUNT(*) INTO faltantes
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN ('ventas', 'pagos_venta', 'libro_mayor',
                         'cierres_dia', 'metodos_pago', 'usuarios');

    IF faltantes > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Faltan tablas base (ventas, pagos_venta, libro_mayor, cierres_dia, metodos_pago o usuarios). No se aplicó ningún cambio.';
    END IF;

    SELECT 5 - COUNT(*) INTO faltantes
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND ((TABLE_NAME = 'ventas'      AND COLUMN_NAME = 'clave_operacion')
        OR (TABLE_NAME = 'pagos_venta' AND COLUMN_NAME = 'tipo')
        OR (TABLE_NAME = 'cierres_dia' AND COLUMN_NAME = 'turno')
        OR (TABLE_NAME = 'cierres_dia' AND COLUMN_NAME = 'total_abonos')
        OR (TABLE_NAME = 'libro_mayor' AND COLUMN_NAME = 'clave_operacion'));

    IF faltantes > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La base no tiene la estructura definitiva (01_bd_definitiva.sql del 2026-11-28). No se aplicó ningún cambio.';
    END IF;

    -- El ENUM de libro_mayor debe ser el definitivo (con o sin 'gasto').
    -- Si tuviera otros valores, ampliarlo podría fallar o perder datos.
    SELECT COLUMN_TYPE INTO tipo_libro
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'libro_mayor'
      AND COLUMN_NAME = 'tipo_movimiento';

    IF tipo_libro IS NULL OR tipo_libro NOT IN (
        'enum(''venta'',''abono_deuda'',''transferencia_deuda'',''pago_tercero'',''envio_bolsillos'',''movimiento_bolsillo'',''pago_compra'',''devolucion_compra'',''compensacion'',''transferencia'',''ajuste'',''reversion'',''otro'')',
        'enum(''venta'',''abono_deuda'',''transferencia_deuda'',''pago_tercero'',''envio_bolsillos'',''movimiento_bolsillo'',''pago_compra'',''devolucion_compra'',''compensacion'',''transferencia'',''ajuste'',''reversion'',''gasto'',''otro'')'
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'libro_mayor.tipo_movimiento tiene valores distintos a los esperados. Revisar antes de continuar. No se aplicó ningún cambio.';
    END IF;
END$$


CREATE PROCEDURE _act_aplicar()
BEGIN
    DECLARE existe INT DEFAULT 0;
    DECLARE vueltas_creada BOOLEAN DEFAULT FALSE;
    DECLARE clausula TEXT DEFAULT NULL;

    -- --------------------------------------------------------
    -- 1. VENTAS: columna vueltas (Script ventas.sql)
    -- --------------------------------------------------------
    SELECT COUNT(*) INTO existe
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ventas'
      AND COLUMN_NAME = 'vueltas';

    IF existe = 0 THEN
        CALL _act_ejecutar(
            'ALTER TABLE ventas
                ADD COLUMN vueltas DECIMAL(12,2) NOT NULL DEFAULT 0
                    COMMENT ''Vueltas entregadas al cliente (informativo; el efectivo usa pagos_venta)''
                    AFTER total');
        SET vueltas_creada = TRUE;
        SELECT 'ventas.vueltas: columna agregada' AS paso;
    ELSE
        SELECT 'ventas.vueltas: ya existía, se omite' AS paso;
    END IF;

    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ventas'
      AND CONSTRAINT_NAME = 'chk_ventas_vueltas';

    IF existe = 0 THEN
        CALL _act_ejecutar(
            'ALTER TABLE ventas
                ADD CONSTRAINT chk_ventas_vueltas CHECK (vueltas >= 0)');
        SELECT 'chk_ventas_vueltas: restricción agregada' AS paso;
    ELSE
        SELECT 'chk_ventas_vueltas: ya existía, se omite' AS paso;
    END IF;

    -- Recuperar las vueltas de ventas anteriores. Solo se conocen las
    -- que quedaron como fila 'vuelto' en pagos_venta (pago por un método
    -- distinto, con vueltas en efectivo). Las de efectivo con efectivo
    -- no se guardaron en ningún lado y quedan en 0.
    -- Solo se hace cuando la columna se acaba de crear: en una segunda
    -- ejecución no se toca ninguna venta.
    IF vueltas_creada THEN
        UPDATE ventas v
        JOIN (
            SELECT id_venta, SUM(monto) AS total_vueltas
            FROM pagos_venta
            WHERE tipo = 'vuelto'
              AND id_venta IS NOT NULL
            GROUP BY id_venta
        ) p ON p.id_venta = v.id_venta
        SET v.vueltas = p.total_vueltas;

        SELECT CONCAT('ventas.vueltas: ', ROW_COUNT(), ' ventas recuperadas desde pagos_venta') AS paso;
    END IF;

    -- --------------------------------------------------------
    -- 2. LIBRO MAYOR: tipo de movimiento 'gasto' (Script gastos.sql)
    -- --------------------------------------------------------
    SELECT COUNT(*) INTO existe
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'libro_mayor'
      AND COLUMN_NAME = 'tipo_movimiento'
      AND COLUMN_TYPE LIKE '%''gasto''%';

    IF existe = 0 THEN
        -- Se conservan todos los valores anteriores en el mismo orden;
        -- 'gasto' se agrega antes de 'otro'. No cambia ningún dato.
        CALL _act_ejecutar(
            'ALTER TABLE libro_mayor
                MODIFY COLUMN tipo_movimiento ENUM(
                    ''venta'',
                    ''abono_deuda'',
                    ''transferencia_deuda'',
                    ''pago_tercero'',
                    ''envio_bolsillos'',
                    ''movimiento_bolsillo'',
                    ''pago_compra'',
                    ''devolucion_compra'',
                    ''compensacion'',
                    ''transferencia'',
                    ''ajuste'',
                    ''reversion'',
                    ''gasto'',
                    ''otro''
                ) NOT NULL');
        SELECT 'libro_mayor.tipo_movimiento: valor gasto agregado' AS paso;
    ELSE
        SELECT 'libro_mayor.tipo_movimiento: ya admitía gasto, se omite' AS paso;
    END IF;

    -- --------------------------------------------------------
    -- 3. TABLA GASTOS (Script gastos.sql)
    -- --------------------------------------------------------
    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'gastos';

    IF existe = 0 THEN
        CALL _act_ejecutar(
            'CREATE TABLE gastos (
                id_gasto INT AUTO_INCREMENT PRIMARY KEY,
                fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
                descripcion VARCHAR(255) NOT NULL,
                monto DECIMAL(12,2) NOT NULL,
                id_metodo INT NOT NULL,
                id_usuario INT NOT NULL,
                id_movimiento BIGINT NOT NULL,
                estado ENUM(''activo'', ''anulado'') NOT NULL DEFAULT ''activo'',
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

                CONSTRAINT chk_gastos_anulacion
                    CHECK (
                        (estado = ''activo''
                            AND fecha_anulacion IS NULL
                            AND id_usuario_anulacion IS NULL
                            AND id_movimiento_reversion IS NULL)
                        OR (estado = ''anulado''
                            AND fecha_anulacion IS NOT NULL
                            AND id_usuario_anulacion IS NOT NULL
                            AND id_movimiento_reversion IS NOT NULL)
                    )
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci');
        SELECT 'gastos: tabla creada' AS paso;
    ELSE
        SELECT 'gastos: la tabla ya existía, se omite' AS paso;
    END IF;

    -- --------------------------------------------------------
    -- 4. CIERRES: total_gastos (Script gastos.sql)
    -- --------------------------------------------------------
    SELECT COUNT(*) INTO existe
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'cierres_dia'
      AND COLUMN_NAME = 'total_gastos';

    IF existe = 0 THEN
        CALL _act_ejecutar(
            'ALTER TABLE cierres_dia
                ADD COLUMN total_gastos DECIMAL(12,2) NOT NULL DEFAULT 0
                    COMMENT ''Gastos vigentes del turno (salidas de Principal tipo gasto)''
                    AFTER total_abonos');
        SELECT 'cierres_dia.total_gastos: columna agregada' AS paso;
    ELSE
        SELECT 'cierres_dia.total_gastos: ya existía, se omite' AS paso;
    END IF;

    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'cierres_dia'
      AND CONSTRAINT_NAME = 'chk_cierres_dia_gastos';

    IF existe = 0 THEN
        CALL _act_ejecutar(
            'ALTER TABLE cierres_dia
                ADD CONSTRAINT chk_cierres_dia_gastos CHECK (total_gastos >= 0)');
        SELECT 'chk_cierres_dia_gastos: restricción agregada' AS paso;
    ELSE
        SELECT 'chk_cierres_dia_gastos: ya existía, se omite' AS paso;
    END IF;

    -- --------------------------------------------------------
    -- 5. CIERRES: conteo físico en la mañana (Script conteo cierre.sql)
    -- --------------------------------------------------------
    -- Solo se reemplaza si la restricción aún exige
    -- efectivo_contado_total IS NULL. La nueva es menos estricta, así
    -- que todos los cierres existentes la cumplen.
    SELECT CHECK_CLAUSE INTO clausula
    FROM information_schema.CHECK_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND CONSTRAINT_NAME = 'chk_cierres_dia_manana';

    IF clausula IS NULL OR clausula LIKE '%efectivo_contado_total%' THEN
        IF clausula IS NOT NULL THEN
            CALL _act_ejecutar('ALTER TABLE cierres_dia DROP CHECK chk_cierres_dia_manana');
        END IF;

        CALL _act_ejecutar(
            'ALTER TABLE cierres_dia
                ADD CONSTRAINT chk_cierres_dia_manana
                    CHECK (
                        turno = ''noche''
                        OR (
                            total_enviado_bolsillos = 0
                            AND cantidad_a_dejar IS NULL
                        )
                    )');
        SELECT 'chk_cierres_dia_manana: actualizada (conteo permitido en la mañana)' AS paso;
    ELSE
        SELECT 'chk_cierres_dia_manana: ya estaba actualizada, se omite' AS paso;
    END IF;
END$$

DELIMITER ;


-- ============================================================
-- 1. COMPROBACIÓN Y APLICACIÓN
-- ============================================================
-- Si la comprobación falla, el cliente se detiene aquí sin cambios en
-- las tablas. Los tres procedimientos _act_* quedan creados (no hacen
-- nada por sí solos); se eliminan en la siguiente ejecución o con
-- DROP PROCEDURE.

CALL _act_comprobar_base();
CALL _act_aplicar();


-- ============================================================
-- 2. LIMPIEZA DE LOS PROCEDIMIENTOS TEMPORALES
-- ============================================================

DROP PROCEDURE IF EXISTS _act_ejecutar;
DROP PROCEDURE IF EXISTS _act_comprobar_base;
DROP PROCEDURE IF EXISTS _act_aplicar;


-- ============================================================
-- 3. VERIFICACIÓN (solo lectura)
-- ============================================================
-- Cada fila debe mostrar estado = 'OK'.

SELECT 'ventas.vueltas' AS elemento,
       IF(COUNT(*) = 1, 'OK', 'FALTA') AS estado
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ventas' AND COLUMN_NAME = 'vueltas'
UNION ALL
SELECT 'libro_mayor.tipo_movimiento incluye gasto',
       IF(COUNT(*) = 1, 'OK', 'FALTA')
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'libro_mayor'
  AND COLUMN_NAME = 'tipo_movimiento' AND COLUMN_TYPE LIKE '%''gasto''%'
UNION ALL
SELECT 'tabla gastos',
       IF(COUNT(*) = 1, 'OK', 'FALTA')
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gastos'
UNION ALL
SELECT 'cierres_dia.total_gastos',
       IF(COUNT(*) = 1, 'OK', 'FALTA')
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cierres_dia' AND COLUMN_NAME = 'total_gastos'
UNION ALL
SELECT 'restricciones nuevas (chk_ventas_vueltas, chk_cierres_dia_gastos, chk_gastos_*)',
       IF(COUNT(*) = 4, 'OK', 'FALTA')
FROM information_schema.CHECK_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME IN ('chk_ventas_vueltas', 'chk_cierres_dia_gastos',
                          'chk_gastos_monto', 'chk_gastos_anulacion')
UNION ALL
SELECT 'chk_cierres_dia_manana sin efectivo_contado_total',
       IF(COUNT(*) = 1, 'OK', 'FALTA')
FROM information_schema.CHECK_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME = 'chk_cierres_dia_manana'
  AND CHECK_CLAUSE NOT LIKE '%efectivo_contado_total%'
UNION ALL
SELECT 'claves foráneas de gastos (5)',
       IF(COUNT(*) = 5, 'OK', 'FALTA')
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'gastos';

-- Resumen de vueltas recuperadas.
SELECT
    COUNT(*) AS ventas,
    SUM(vueltas > 0) AS ventas_con_vueltas,
    SUM(vueltas) AS total_vueltas
FROM ventas;

-- ============================================================
-- FIN DEL SCRIPT
-- ============================================================
