"""
Fase 4: servicio central de dinero (REGLAS.md §6 y §13).

Las pruebas usan variaciones relativas de saldo para no depender del
estado inicial de la base.
"""
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.models.cajas import Caja
from app.models.libro_mayor import LibroMayor
from app.services import dinero_service as dinero
from app.services.dinero_service import (
    CAJA_CHANCE,
    CAJA_PRINCIPAL,
    CAJA_RECARGAS,
)


def saldo(db, id_caja) -> Decimal:
    db.flush()
    return Decimal(db.get(Caja, id_caja).saldo_actual)


def vaciar_caja(db, id_caja, id_usuario):
    """Deja la caja en 0 mediante un ajuste (si tiene saldo positivo)."""
    actual = saldo(db, id_caja)
    if actual > 0:
        dinero.registrar_ajuste(
            db, id_caja=id_caja, monto=-actual, id_usuario=id_usuario, motivo="Preparar prueba"
        )


def assert_consistente(db):
    for id_caja, datos in dinero.verificar_consistencia_cajas(db).items():
        assert datos["coincide"], f"Caja {id_caja}: {datos}"


# ============================================================
# ENTRADAS Y DISTRIBUCIÓN POR CONCEPTO
# ============================================================

def test_venta_acredita_cada_caja_segun_concepto(db, vendedor):
    antes = {c: saldo(db, c) for c in (CAJA_PRINCIPAL, CAJA_CHANCE, CAJA_RECARGAS)}

    # Productos 20.000 + adicional 3.000 -> Principal; recargas 10.000; chance 5.000.
    for concepto, monto in (("productos", 23000), ("recarga", 10000), ("chance", 5000)):
        dinero.acreditar_caja(
            db,
            id_caja=dinero.CAJA_POR_CONCEPTO[concepto],
            monto=monto,
            tipo="venta",
            id_usuario=vendedor.id_usuario,
            referencia_tipo="venta",
            referencia_id=1,
        )

    assert saldo(db, CAJA_PRINCIPAL) - antes[CAJA_PRINCIPAL] == Decimal("23000")
    assert saldo(db, CAJA_RECARGAS) - antes[CAJA_RECARGAS] == Decimal("10000")
    assert saldo(db, CAJA_CHANCE) - antes[CAJA_CHANCE] == Decimal("5000")


def test_movimiento_queda_en_libro_mayor(db, vendedor):
    movimiento = dinero.acreditar_caja(
        db,
        id_caja=CAJA_PRINCIPAL,
        monto=Decimal("1500.50"),
        tipo="venta",
        id_usuario=vendedor.id_usuario,
        concepto="Prueba",
    )

    guardado = db.get(LibroMayor, movimiento.id_movimiento)
    assert guardado.monto == Decimal("1500.50")
    assert guardado.origen_tipo == "externo"
    assert guardado.destino_tipo == "caja"
    assert guardado.destino_id == CAJA_PRINCIPAL
    assert guardado.naturaleza == "fisica"
    assert guardado.id_usuario == vendedor.id_usuario
    assert guardado.fecha is not None


def test_monto_no_positivo_es_rechazado(db, vendedor):
    for monto in (0, -100):
        with pytest.raises(HTTPException) as error:
            dinero.acreditar_caja(
                db, id_caja=CAJA_PRINCIPAL, monto=monto, tipo="venta", id_usuario=vendedor.id_usuario
            )
        assert error.value.status_code == 400


# ============================================================
# SALDOS NEGATIVOS (REGLA F4)
# ============================================================

def test_transferencia_deuda_puede_dejar_principal_negativa(db, admin, vendedor):
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)
    recargas_antes = saldo(db, CAJA_RECARGAS)

    movimiento = dinero.transferir_entre_cajas(
        db,
        id_caja_origen=CAJA_PRINCIPAL,
        id_caja_destino=CAJA_RECARGAS,
        monto=10000,
        tipo="transferencia_deuda",
        naturaleza="contable",
        id_usuario=vendedor.id_usuario,
    )

    assert saldo(db, CAJA_PRINCIPAL) == Decimal("-10000")
    assert saldo(db, CAJA_RECARGAS) - recargas_antes == Decimal("10000")
    assert movimiento.naturaleza == "contable"
    assert_consistente(db)


@pytest.mark.parametrize("tipo", ["pago_compra", "envio_bolsillos", "transferencia", "otro"])
def test_otras_salidas_de_principal_exigen_saldo(db, admin, tipo):
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)

    with pytest.raises(HTTPException) as error:
        dinero.debitar_caja(
            db,
            id_caja=CAJA_PRINCIPAL,
            monto=1,
            tipo=tipo,
            id_usuario=admin.id_usuario,
            destino_tipo="externo",
        )

    assert error.value.status_code == 400
    assert saldo(db, CAJA_PRINCIPAL) == Decimal("0")


@pytest.mark.parametrize("id_caja", [CAJA_RECARGAS, CAJA_CHANCE])
def test_recargas_y_chance_nunca_quedan_negativas(db, admin, id_caja):
    vaciar_caja(db, id_caja, admin.id_usuario)

    # Ni siquiera con el tipo que permite negativo en Principal.
    for tipo in ("pago_tercero", "transferencia_deuda"):
        with pytest.raises(HTTPException) as error:
            dinero.registrar_movimiento(
                db,
                tipo=tipo,
                origen_tipo="caja",
                origen_id=id_caja,
                destino_tipo="caja" if tipo == "transferencia_deuda" else "proveedor",
                destino_id=CAJA_PRINCIPAL if tipo == "transferencia_deuda" else None,
                monto=1,
                id_usuario=admin.id_usuario,
            )
        assert error.value.status_code == 400

    assert saldo(db, id_caja) == Decimal("0")


def test_pago_tercero_con_saldo_suficiente(db, admin):
    vaciar_caja(db, CAJA_RECARGAS, admin.id_usuario)
    dinero.acreditar_caja(db, id_caja=CAJA_RECARGAS, monto=100000, tipo="venta", id_usuario=admin.id_usuario)

    dinero.debitar_caja(
        db,
        id_caja=CAJA_RECARGAS,
        monto=80000,
        tipo="pago_tercero",
        id_usuario=admin.id_usuario,
        destino_tipo="proveedor",
    )

    assert saldo(db, CAJA_RECARGAS) == Decimal("20000")
    assert_consistente(db)


# ============================================================
# IDEMPOTENCIA
# ============================================================

def test_clave_operacion_repetida_no_duplica(db, vendedor):
    antes = saldo(db, CAJA_PRINCIPAL)
    datos = dict(
        id_caja=CAJA_PRINCIPAL,
        monto=5000,
        tipo="venta",
        id_usuario=vendedor.id_usuario,
        clave_operacion="pytest:venta:reintento",
    )

    dinero.acreditar_caja(db, **datos)

    with pytest.raises(HTTPException) as error:
        dinero.acreditar_caja(db, **datos)

    assert error.value.status_code == 409
    assert saldo(db, CAJA_PRINCIPAL) - antes == Decimal("5000")
    assert db.query(LibroMayor).filter_by(clave_operacion="pytest:venta:reintento").count() == 1


# ============================================================
# AJUSTES Y REVERSIONES
# ============================================================

def test_ajuste_positivo_y_negativo(db, admin):
    vaciar_caja(db, CAJA_CHANCE, admin.id_usuario)

    dinero.registrar_ajuste(db, id_caja=CAJA_CHANCE, monto=7000, id_usuario=admin.id_usuario, motivo="Sobrante")
    dinero.registrar_ajuste(db, id_caja=CAJA_CHANCE, monto=-2000, id_usuario=admin.id_usuario, motivo="Faltante")

    assert saldo(db, CAJA_CHANCE) == Decimal("5000")

    with pytest.raises(HTTPException):
        dinero.registrar_ajuste(db, id_caja=CAJA_CHANCE, monto=-5001, id_usuario=admin.id_usuario, motivo="Excede")

    with pytest.raises(HTTPException):
        dinero.registrar_ajuste(db, id_caja=CAJA_CHANCE, monto=100, id_usuario=admin.id_usuario, motivo="  ")

    assert_consistente(db)


def test_ajuste_no_deja_principal_negativa(db, admin):
    vaciar_caja(db, CAJA_PRINCIPAL, admin.id_usuario)

    with pytest.raises(HTTPException):
        dinero.registrar_ajuste(db, id_caja=CAJA_PRINCIPAL, monto=-1, id_usuario=admin.id_usuario, motivo="Prueba")


def test_reversion_conserva_historial_y_no_se_repite(db, admin):
    antes = saldo(db, CAJA_PRINCIPAL)

    original = dinero.acreditar_caja(
        db, id_caja=CAJA_PRINCIPAL, monto=12000, tipo="venta", id_usuario=admin.id_usuario
    )
    reversion = dinero.revertir_movimiento(
        db, id_movimiento=original.id_movimiento, id_usuario=admin.id_usuario, motivo="Venta errada"
    )

    assert saldo(db, CAJA_PRINCIPAL) == antes
    assert reversion.tipo_movimiento == "reversion"
    assert reversion.origen_tipo == "caja" and reversion.origen_id == CAJA_PRINCIPAL
    assert reversion.id_movimiento_revertido == original.id_movimiento
    # El original sigue existiendo y activo.
    assert db.get(LibroMayor, original.id_movimiento).estado == "activo"

    with pytest.raises(HTTPException) as error:
        dinero.revertir_movimiento(
            db, id_movimiento=original.id_movimiento, id_usuario=admin.id_usuario, motivo="Otra vez"
        )
    assert error.value.status_code == 409

    with pytest.raises(HTTPException):
        dinero.revertir_movimiento(
            db, id_movimiento=reversion.id_movimiento, id_usuario=admin.id_usuario, motivo="Revertir reversión"
        )

    assert_consistente(db)


def test_reversion_de_transferencia_deuda_exige_saldo_en_recargas(db, admin):
    vaciar_caja(db, CAJA_RECARGAS, admin.id_usuario)

    transferencia = dinero.transferir_entre_cajas(
        db,
        id_caja_origen=CAJA_PRINCIPAL,
        id_caja_destino=CAJA_RECARGAS,
        monto=10000,
        tipo="transferencia_deuda",
        naturaleza="contable",
        id_usuario=admin.id_usuario,
    )

    # Recargas gasta parte de lo recibido: ya no alcanza para revertir.
    dinero.debitar_caja(
        db, id_caja=CAJA_RECARGAS, monto=4000, tipo="pago_tercero",
        id_usuario=admin.id_usuario, destino_tipo="proveedor",
    )

    with pytest.raises(HTTPException) as error:
        dinero.revertir_movimiento(
            db, id_movimiento=transferencia.id_movimiento, id_usuario=admin.id_usuario, motivo="Prueba"
        )
    assert error.value.status_code == 400


# ============================================================
# RECONSTRUCCIÓN
# ============================================================

def test_saldos_reconstruidos_desde_el_libro_mayor(db, admin, vendedor):
    for id_caja in (CAJA_PRINCIPAL, CAJA_CHANCE, CAJA_RECARGAS):
        vaciar_caja(db, id_caja, admin.id_usuario)

    # Escenario del día (REGLAS §9): venta, deuda con transferencias,
    # abonos, pago a tercero.
    dinero.acreditar_caja(db, id_caja=CAJA_PRINCIPAL, monto=20000, tipo="venta", id_usuario=vendedor.id_usuario)
    dinero.acreditar_caja(db, id_caja=CAJA_RECARGAS, monto=10000, tipo="venta", id_usuario=vendedor.id_usuario)
    dinero.transferir_entre_cajas(
        db, id_caja_origen=CAJA_PRINCIPAL, id_caja_destino=CAJA_RECARGAS, monto=10000,
        tipo="transferencia_deuda", naturaleza="contable", id_usuario=vendedor.id_usuario,
    )
    dinero.transferir_entre_cajas(
        db, id_caja_origen=CAJA_PRINCIPAL, id_caja_destino=CAJA_CHANCE, monto=5000,
        tipo="transferencia_deuda", naturaleza="contable", id_usuario=vendedor.id_usuario,
    )
    dinero.acreditar_caja(db, id_caja=CAJA_PRINCIPAL, monto=20000, tipo="abono_deuda", id_usuario=vendedor.id_usuario)
    dinero.debitar_caja(
        db, id_caja=CAJA_RECARGAS, monto=15000, tipo="pago_tercero",
        id_usuario=vendedor.id_usuario, destino_tipo="proveedor",
    )

    assert saldo(db, CAJA_PRINCIPAL) == Decimal("25000")
    assert saldo(db, CAJA_RECARGAS) == Decimal("5000")
    assert saldo(db, CAJA_CHANCE) == Decimal("5000")
    assert_consistente(db)
