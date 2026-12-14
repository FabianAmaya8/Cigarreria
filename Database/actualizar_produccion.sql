-- ============================================================
-- CIGARRERÍA JJ — ACTUALIZACIÓN DE LA BASE DE PRODUCCIÓN
-- Versión 26.12.100 · MySQL 8.0.16 o superior (probado en MySQL 8.0.45)
-- ============================================================
--
-- Lleva una base de producción al día hasta la versión anterior a la
-- 26.12.100 a la estructura actual, igual a crear_base_datos.sql.
-- Cambios de la 26.12.100 (operaciones sin conexión, PLAN_OFFLINE.md):
--
--   1. Tabla nueva `dispositivos`: identificador estable de cada
--      instalación de la app (o navegador). Informativo: nunca se usa
--      para autorizar. Sin tokens de notificaciones push.
--   2. En `proveedores` y `compras`, tres columnas nuevas (NULL):
--        clave_operacion            VARCHAR(100) UNIQUE
--        id_dispositivo             INT FK → dispositivos
--        fecha_registro_dispositivo DATETIME (hora del dispositivo, UTC,
--                                   solo informativa)
--
-- Este es el ÚNICO archivo de actualización de la etapa: cada cambio de
-- estructura de la versión se agrega aquí (PLAN_OFFLINE.md, sección 7).
--
-- GARANTÍAS
--   - Idempotente: cada cambio se aplica solo si falta. Ejecutarlo dos
--     veces no duplica tablas, columnas, índices ni claves foráneas.
--   - No borra ni modifica datos existentes: las columnas nuevas quedan
--     en NULL en los registros anteriores (no se inventan datos).
--   - Se detiene sin cambiar nada si la base no es Cigarreria_JJ, si no
--     tiene la estructura de partida esperada o si ya existe una tabla
--     `dispositivos` con otra estructura.
--
-- ANTES DE EJECUTAR
--   1. Respaldo completo de producción:
--        mysqldump -u root -p --single-transaction --routines \
--          --triggers Cigarreria_JJ > respaldo_antes_26.12.100.sql
--   2. Detener el backend (o hacerlo fuera del horario de venta): los
--      ALTER TABLE bloquean brevemente compras y proveedores.
--   3. Ejecutar sin --force, para que el cliente se detenga ante
--      cualquier error:
--        mysql -u root -p < actualizar_produccion.sql
--   4. Revisar el resultado de la sección de verificación (al final):
--      todas las filas deben decir OK.
--   5. Actualizar el backend a la 26.12.100. El backend anterior sigue
--      funcionando con la base actualizada (las columnas nuevas admiten
--      NULL), pero el nuevo no funciona sin este script.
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
-- Se eliminan al final. Solo leen information_schema y ejecutan lo
-- que falta.

DROP PROCEDURE IF EXISTS _act_ejecutar;
DROP PROCEDURE IF EXISTS _act_comprobar_base;
DROP PROCEDURE IF EXISTS _act_agregar_columna;
DROP PROCEDURE IF EXISTS _act_agregar_unico;
DROP PROCEDURE IF EXISTS _act_agregar_fk;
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


-- Verifica que la base sea la correcta y tenga la estructura de
-- partida. No modifica nada.
CREATE PROCEDURE _act_comprobar_base()
BEGIN
    DECLARE faltantes INT DEFAULT 0;
    DECLARE existe INT DEFAULT 0;

    IF DATABASE() IS NULL OR DATABASE() <> 'Cigarreria_JJ' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Base de destino incorrecta: se esperaba Cigarreria_JJ. No se aplicó ningún cambio.';
    END IF;

    -- Tablas que se modifican o referencian.
    SELECT 3 - COUNT(*) INTO faltantes
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME IN ('usuarios', 'proveedores', 'compras');

    IF faltantes > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Faltan tablas base (usuarios, proveedores o compras). No se aplicó ningún cambio.';
    END IF;

    -- Marcadores de la versión anterior (todos los cambios previos
    -- aplicados): tabla gastos, ventas.vueltas y proveedores.id_caja_tercero.
    SELECT 3 - COUNT(*) INTO faltantes
    FROM (
        SELECT TABLE_NAME FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gastos'
        UNION ALL
        SELECT TABLE_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND ((TABLE_NAME = 'ventas' AND COLUMN_NAME = 'vueltas')
            OR (TABLE_NAME = 'proveedores' AND COLUMN_NAME = 'id_caja_tercero'))
    ) AS marcadores;

    IF faltantes > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Base desactualizada: falta gastos, ventas.vueltas o proveedores.id_caja_tercero. No se aplicó ningún cambio.';
    END IF;

    -- Si `dispositivos` ya existe, debe ser la de esta versión.
    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dispositivos';

    IF existe = 1 THEN
        SELECT 7 - COUNT(*) INTO faltantes
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'dispositivos'
          AND COLUMN_NAME IN ('id_dispositivo', 'identificador', 'plataforma', 'version_app',
                              'id_usuario_ultimo', 'fecha_registro', 'ultima_actividad');

        IF faltantes > 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Ya existe una tabla dispositivos con otra estructura. Revisar antes de continuar. No se aplicó ningún cambio.';
        END IF;
    END IF;
END$$


-- Agrega una columna si falta.
CREATE PROCEDURE _act_agregar_columna(IN tabla VARCHAR(64), IN columna VARCHAR(64), IN definicion TEXT)
BEGIN
    DECLARE existe INT DEFAULT 0;

    SELECT COUNT(*) INTO existe
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = tabla AND COLUMN_NAME = columna;

    IF existe = 0 THEN
        CALL _act_ejecutar(CONCAT('ALTER TABLE ', tabla, ' ADD COLUMN ', columna, ' ', definicion));
        SELECT CONCAT(tabla, '.', columna, ': columna agregada') AS paso;
    ELSE
        SELECT CONCAT(tabla, '.', columna, ': ya existía, se omite') AS paso;
    END IF;
END$$


-- Agrega una restricción UNIQUE si falta (por nombre).
CREATE PROCEDURE _act_agregar_unico(IN tabla VARCHAR(64), IN nombre VARCHAR(64), IN columna VARCHAR(64))
BEGIN
    DECLARE existe INT DEFAULT 0;

    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = tabla
      AND CONSTRAINT_NAME = nombre AND CONSTRAINT_TYPE = 'UNIQUE';

    IF existe = 0 THEN
        CALL _act_ejecutar(CONCAT('ALTER TABLE ', tabla, ' ADD CONSTRAINT ', nombre, ' UNIQUE (', columna, ')'));
        SELECT CONCAT(nombre, ': restricción agregada') AS paso;
    ELSE
        SELECT CONCAT(nombre, ': ya existía, se omite') AS paso;
    END IF;
END$$


-- Agrega una clave foránea si falta (por nombre).
CREATE PROCEDURE _act_agregar_fk(
    IN tabla VARCHAR(64), IN nombre VARCHAR(64), IN columna VARCHAR(64),
    IN tabla_ref VARCHAR(64), IN columna_ref VARCHAR(64))
BEGIN
    DECLARE existe INT DEFAULT 0;

    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = tabla
      AND CONSTRAINT_NAME = nombre AND CONSTRAINT_TYPE = 'FOREIGN KEY';

    IF existe = 0 THEN
        CALL _act_ejecutar(CONCAT(
            'ALTER TABLE ', tabla, ' ADD CONSTRAINT ', nombre,
            ' FOREIGN KEY (', columna, ') REFERENCES ', tabla_ref, '(', columna_ref, ')'));
        SELECT CONCAT(nombre, ': clave foránea agregada') AS paso;
    ELSE
        SELECT CONCAT(nombre, ': ya existía, se omite') AS paso;
    END IF;
END$$


CREATE PROCEDURE _act_aplicar()
BEGIN
    DECLARE existe INT DEFAULT 0;

    -- --------------------------------------------------------
    -- 1. TABLA DISPOSITIVOS
    -- --------------------------------------------------------
    SELECT COUNT(*) INTO existe
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dispositivos';

    IF existe = 0 THEN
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
        SELECT 'dispositivos: tabla creada' AS paso;
    ELSE
        SELECT 'dispositivos: ya existía, se omite' AS paso;
    END IF;

    -- --------------------------------------------------------
    -- 2. PROVEEDORES: columnas de operaciones sin conexión
    -- --------------------------------------------------------
    CALL _act_agregar_columna('proveedores', 'clave_operacion',
        'VARCHAR(100) NULL AFTER id_caja_tercero');
    CALL _act_agregar_columna('proveedores', 'id_dispositivo',
        'INT NULL AFTER clave_operacion');
    CALL _act_agregar_columna('proveedores', 'fecha_registro_dispositivo',
        'DATETIME NULL AFTER id_dispositivo');

    -- --------------------------------------------------------
    -- 3. COMPRAS: columnas de operaciones sin conexión
    -- --------------------------------------------------------
    CALL _act_agregar_columna('compras', 'clave_operacion',
        'VARCHAR(100) NULL AFTER observaciones');
    CALL _act_agregar_columna('compras', 'id_dispositivo',
        'INT NULL AFTER clave_operacion');
    CALL _act_agregar_columna('compras', 'fecha_registro_dispositivo',
        'DATETIME NULL AFTER id_dispositivo');

    -- --------------------------------------------------------
    -- 4. RESTRICCIONES: únicas y claves foráneas
    -- --------------------------------------------------------
    -- Las columnas nuevas solo tienen NULL, que UNIQUE admite repetido.
    CALL _act_agregar_unico('proveedores', 'uq_proveedores_clave_operacion', 'clave_operacion');
    CALL _act_agregar_unico('compras', 'uq_compras_clave_operacion', 'clave_operacion');

    CALL _act_agregar_fk('proveedores', 'fk_proveedores_dispositivo', 'id_dispositivo',
                         'dispositivos', 'id_dispositivo');
    CALL _act_agregar_fk('compras', 'fk_compras_dispositivo', 'id_dispositivo',
                         'dispositivos', 'id_dispositivo');
END$$

DELIMITER ;


-- ============================================================
-- 1. APLICACIÓN
-- ============================================================
-- Si la comprobación falla, el cliente mysql se detiene aquí (sin
-- --force) y no se modifica nada. Los procedimientos _act_* quedan
-- creados (no hacen nada por sí solos); se eliminan en la siguiente
-- ejecución o con DROP PROCEDURE.

CALL _act_comprobar_base();
CALL _act_aplicar();


-- ============================================================
-- 2. LIMPIEZA DE LOS PROCEDIMIENTOS TEMPORALES
-- ============================================================

DROP PROCEDURE IF EXISTS _act_ejecutar;
DROP PROCEDURE IF EXISTS _act_comprobar_base;
DROP PROCEDURE IF EXISTS _act_agregar_columna;
DROP PROCEDURE IF EXISTS _act_agregar_unico;
DROP PROCEDURE IF EXISTS _act_agregar_fk;
DROP PROCEDURE IF EXISTS _act_aplicar;


-- ============================================================
-- 3. VERIFICACIÓN (solo lectura)
-- ============================================================
-- Cada fila debe mostrar estado = 'OK'.

SELECT 'tabla dispositivos' AS elemento,
       IF(COUNT(*) = 1, 'OK', 'FALTA') AS estado
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dispositivos'
UNION ALL
SELECT 'columnas nuevas en proveedores y compras (6)',
       IF(COUNT(*) = 6, 'OK', 'FALTA')
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('proveedores', 'compras')
  AND COLUMN_NAME IN ('clave_operacion', 'id_dispositivo', 'fecha_registro_dispositivo')
UNION ALL
SELECT 'restricciones únicas (dispositivos, proveedores, compras)',
       IF(COUNT(*) = 3, 'OK', 'FALTA')
FROM information_schema.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_TYPE = 'UNIQUE'
  AND CONSTRAINT_NAME IN ('uq_dispositivos_identificador',
                          'uq_proveedores_clave_operacion',
                          'uq_compras_clave_operacion')
UNION ALL
SELECT 'claves foráneas nuevas (3)',
       IF(COUNT(*) = 3, 'OK', 'FALTA')
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME IN ('fk_dispositivos_usuario',
                          'fk_proveedores_dispositivo',
                          'fk_compras_dispositivo');

-- Los registros anteriores quedan sin dispositivo (resumen informativo).
SELECT
    (SELECT COUNT(*) FROM proveedores) AS proveedores,
    (SELECT COUNT(*) FROM proveedores WHERE id_dispositivo IS NOT NULL) AS proveedores_con_dispositivo,
    (SELECT COUNT(*) FROM compras) AS compras,
    (SELECT COUNT(*) FROM compras WHERE id_dispositivo IS NOT NULL) AS compras_con_dispositivo,
    (SELECT COUNT(*) FROM dispositivos) AS dispositivos;

-- ============================================================
-- FIN DEL SCRIPT
-- ============================================================
