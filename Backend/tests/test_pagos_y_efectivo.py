"""
Fase 4: pagos por método, vueltas (F1) y efectivo estimado (F2).
REGLAS.md §8.
"""
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.core.tiempo import ahora_utc, hoy_negocio
from app.models.cierre_dia import CierreDia
from app.models.ventas import Venta
from app.services import efectivo_service as efectivo
from app.services.pagos_service import PagoRecibido, calcular_pagos, registrar_pagos

EFECTIVO, TARJETA, DAVIPLATA, NEQUI = 1, 2, 3, 4


def filas(resultado):
    return [(f.id_metodo, f.tipo, f.monto) for f in resultado.filas]


def pagos(*pares):
    return [PagoRecibido(id_metodo=m, monto=Decimal(str(v))) for m, v in pares]


# ============================================================
# REGLA F1: VUELTAS
# ============================================================

def test_pago_exacto_en_efectivo(db):
    r = calcular_pagos(db, pagos((EFECTIVO, 15000)), 15000)

    assert filas(r) == [(EFECTIVO, "pago", Decimal("15000.00"))]
    assert r.vueltas == 0
    assert r.salida_efectivo == 0


def test_efectivo_con_vueltas_en_efectivo_registra_neto(db):
    # Entrega 20.000 en efectivo para 15.000: se registra el neto.
    r = calcular_pagos(db, pagos((EFECTIVO, 20000)), 15000)

    assert filas(r) == [(EFECTIVO, "pago", Decimal("15000.00"))]
    assert r.vueltas == Decimal("5000")
    assert r.total_recibido == Decimal("20000")
    assert r.salida_efectivo == 0


def test_nequi_mayor_al_total_registra_vuelto_en_efectivo(db):
    # Ejemplo de REGLAS §8: Nequi +20.000, efectivo -5.000, neto 15.000.
    r = calcular_pagos(db, pagos((NEQUI, 20000)), 15000)

    assert filas(r) == [
        (NEQUI, "pago", Decimal("20000.00")),
        (EFECTIVO, "vuelto", Decimal("5000.00")),
    ]
    assert r.vueltas == Decimal("5000")
    assert r.salida_efectivo == Decimal("5000")


def test_mixto_con_vueltas_mayores_al_efectivo_recibido(db):
    # Total 15.000; Nequi 20.000 + efectivo 2.000; vueltas 7.000.
    r = calcular_pagos(db, pagos((NEQUI, 20000), (EFECTIVO, 2000)), 15000)

    assert filas(r) == [
        (NEQUI, "pago", Decimal("20000.00")),
        (EFECTIVO, "vuelto", Decimal("5000.00")),
    ]
    assert r.vueltas == Decimal("7000")
    assert r.salida_efectivo == Decimal("5000")


def test_mixto_con_vueltas_cubiertas_por_el_efectivo(db):
    # Total 15.000; Nequi 10.000 + efectivo 10.000; vueltas 5.000.
    r = calcular_pagos(db, pagos((NEQUI, 10000), (EFECTIVO, 10000)), 15000)

    assert filas(r) == [
        (NEQUI, "pago", Decimal("10000.00")),
        (EFECTIVO, "pago", Decimal("5000.00")),
    ]
    assert r.salida_efectivo == 0


def test_mixto_exacto_sin_vueltas(db):
    r = calcular_pagos(db, pagos((DAVIPLATA, 8000), (TARJETA, 7000)), 15000)

    assert filas(r) == [
        (DAVIPLATA, "pago", Decimal("8000.00")),
        (TARJETA, "pago", Decimal("7000.00")),
    ]


def test_pagos_del_mismo_metodo_se_agrupan(db):
    r = calcular_pagos(db, pagos((EFECTIVO, 5000), (EFECTIVO, 10000)), 15000)

    assert filas(r) == [(EFECTIVO, "pago", Decimal("15000.00"))]


@pytest.mark.parametrize(
    "lista, total",
    [
        ([(EFECTIVO, 10000)], 15000),     # no cubre el total
        ([(99, 15000)], 15000),           # método inexistente
        ([(EFECTIVO, 0)], 15000),         # pago en cero
        ([], 15000),                      # sin pagos
        ([(EFECTIVO, 1000)], 0),          # total inválido
    ],
)
def test_pagos_invalidos(db, lista, total):
    with pytest.raises(HTTPException) as error:
        calcular_pagos(db, pagos(*lista), total)
    assert error.value.status_code == 400


def test_registrar_pagos_de_venta(db, vendedor):
    venta = Venta(id_usuario=vendedor.id_usuario, total=Decimal("15000"), estado="pagada")
    db.add(venta)
    db.flush()

    r = calcular_pagos(db, pagos((NEQUI, 20000)), 15000)
    registros = registrar_pagos(db, r, id_usuario=vendedor.id_usuario, id_venta=venta.id_venta)

    assert len(registros) == 2
    assert all(p.id_venta == venta.id_venta and p.id_deuda is None for p in registros)
    assert all(p.id_usuario == vendedor.id_usuario for p in registros)


# ============================================================
# REGLA F2: EFECTIVO ESTIMADO
# ============================================================

def crear_venta_con_pagos(db, usuario, lista, total):
    venta = Venta(id_usuario=usuario.id_usuario, total=Decimal(str(total)), estado="pagada")
    db.add(venta)
    db.flush()
    resultado = calcular_pagos(db, pagos(*lista), total)
    registrar_pagos(db, resultado, id_usuario=usuario.id_usuario, id_venta=venta.id_venta)
    return resultado


def crear_cierre(db, usuario, *, estimado, contado=None):
    """Cierre mínimo encadenado al último existente."""
    ultimo = efectivo.obtener_ultimo_cierre(db)
    cierre = CierreDia(
        turno="noche" if contado is not None else "manana",
        fecha=hoy_negocio(),
        periodo_desde=ultimo.periodo_hasta if ultimo else None,
        periodo_hasta=ahora_utc(),
        id_cierre_anterior=ultimo.id_cierre if ultimo else None,
        efectivo_estimado=Decimal(str(estimado)),
        efectivo_contado_total=Decimal(str(contado)) if contado is not None else None,
        diferencia_efectivo=(Decimal(str(contado)) - Decimal(str(estimado))) if contado is not None else None,
        id_usuario=usuario.id_usuario,
    )
    db.add(cierre)
    db.flush()
    return cierre


def test_efectivo_estimado_suma_entradas_y_resta_vueltas(db, vendedor):
    antes = efectivo.calcular_efectivo_estimado(db)

    crear_venta_con_pagos(db, vendedor, [(EFECTIVO, 30000)], 30000)   # +30.000
    crear_venta_con_pagos(db, vendedor, [(NEQUI, 20000)], 15000)      # -5.000 (vuelto)
    crear_venta_con_pagos(db, vendedor, [(EFECTIVO, 20000)], 18000)   # +18.000 (neto)
    crear_venta_con_pagos(db, vendedor, [(DAVIPLATA, 9000)], 9000)    # sin efecto

    despues = efectivo.calcular_efectivo_estimado(db)

    assert despues.entradas - antes.entradas == Decimal("48000")
    assert despues.salidas - antes.salidas == Decimal("5000")
    assert despues.estimado - antes.estimado == Decimal("43000")


def test_efectivo_inicial_desde_cierre_con_y_sin_conteo(db, admin, vendedor):
    # Sin conteo: el inicial del turno siguiente es el estimado del cierre.
    sin_conteo = crear_cierre(db, admin, estimado=148000)
    resumen = efectivo.calcular_efectivo_estimado(db)
    assert resumen.id_ultimo_cierre == sin_conteo.id_cierre
    assert resumen.efectivo_inicial == Decimal("148000")

    # Con conteo: el inicial es lo contado, aunque haya diferencia.
    con_conteo = crear_cierre(db, admin, estimado=448000, contado=446000)
    resumen = efectivo.calcular_efectivo_estimado(db)
    assert resumen.id_ultimo_cierre == con_conteo.id_cierre
    assert resumen.efectivo_inicial == Decimal("446000")


def test_pagos_anteriores_al_cierre_no_cuentan_en_el_turno(db, admin, vendedor):
    crear_venta_con_pagos(db, vendedor, [(EFECTIVO, 50000)], 50000)

    # Cierre posterior al pago (marca de tiempo un segundo después).
    cierre = crear_cierre(db, admin, estimado=0)
    cierre.periodo_hasta = ahora_utc() + timedelta(seconds=1)
    db.flush()

    resumen = efectivo.calcular_efectivo_estimado(db)
    assert resumen.entradas == 0
    assert resumen.salidas == 0
    assert resumen.estimado == 0


def test_validar_efectivo_para_vueltas(db, admin, vendedor):
    cierre = crear_cierre(db, admin, estimado=3000)
    cierre.periodo_hasta = ahora_utc() + timedelta(seconds=1)
    db.flush()

    # Hay 3.000 estimados: alcanza para 3.000, no para 3.001.
    efectivo.validar_efectivo_para_vueltas(db, 3000)
    efectivo.validar_efectivo_para_vueltas(db, 0)

    with pytest.raises(HTTPException) as error:
        efectivo.validar_efectivo_para_vueltas(db, 3001)
    assert error.value.status_code == 400
