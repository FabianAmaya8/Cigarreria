"""
Reglas de inventario por presentación (REGLAS.md §5).

    - Apertura automática: solo las presentaciones con
      apertura_automatica se abren solas cuando faltan unidades (p. ej.
      el medio de cigarrillos). Un six pack sin esa bandera no se abre
      solo: se abre manualmente.
    - Al abrirse, una presentación se convierte en su presentación
      destino (o en unidades base si no tiene destino).
    - Armar con sueltas: una presentación sellada solo se completa con
      unidades sueltas si tiene permite_armar_con_sueltas.
    - Toda variación registra movimientos con el factor histórico.

El plan se calcula sobre una copia en memoria del stock (sirve para
validar el carrito sin tocar la base) y luego se aplica sobre las filas
bloqueadas.
"""
from dataclasses import dataclass, field
from typing import Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.tiempo import ahora_utc
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.movimientos_inventario import MovimientoInventario
from app.models.presentaciones_producto import PresentacionProducto


# ============================================================
# ESTADO EN MEMORIA
# ============================================================

@dataclass
class Existencias:
    """Copia del stock de un producto en un almacén."""
    sueltas: int
    selladas: Dict[int, int]
    presentaciones: Dict[int, PresentacionProducto]
    operaciones: List[tuple] = field(default_factory=list)

    def base(self) -> Optional[PresentacionProducto]:
        return next((p for p in self.presentaciones.values() if p.cantidad_base == 1), None)

    def destino(self, presentacion: PresentacionProducto) -> Optional[PresentacionProducto]:
        if presentacion.id_presentacion_destino:
            return self.presentaciones.get(presentacion.id_presentacion_destino)
        return self.base()


def _nombre(presentacion: PresentacionProducto) -> str:
    producto = presentacion.producto.nombre if presentacion.producto else ""
    return f"{presentacion.nombre} de {producto}".strip()


def cargar_existencias(db: Session, inventario: Optional[Inventario], id_producto: int) -> Existencias:
    presentaciones = {
        p.id_presentacion: p
        for p in db.query(PresentacionProducto).filter(PresentacionProducto.id_producto == id_producto).all()
    }

    selladas = {}
    if inventario is not None:
        for fila in db.query(InventarioPresentacion).filter_by(id_inventario=inventario.id_inventario).all():
            selladas[fila.id_presentacion] = fila.cantidad_sellada or 0

    return Existencias(
        sueltas=(inventario.stock or 0) if inventario is not None else 0,
        selladas=selladas,
        presentaciones=presentaciones,
    )


# ============================================================
# PLANIFICACIÓN
# ============================================================

def abrir(existencias: Existencias, presentacion: PresentacionProducto, cantidad: int = 1) -> None:
    """Abre presentaciones selladas y las convierte en su destino."""
    if presentacion.cantidad_base <= 1:
        raise HTTPException(status_code=400, detail="La unidad base no se puede abrir")

    disponibles = existencias.selladas.get(presentacion.id_presentacion, 0)
    if disponibles < cantidad:
        raise HTTPException(
            status_code=400,
            detail=f"No hay suficientes {_nombre(presentacion)} selladas para abrir: disponibles {disponibles}",
        )

    destino = existencias.destino(presentacion)
    if destino is None:
        raise HTTPException(status_code=400, detail="El producto no tiene presentación base configurada")

    if presentacion.cantidad_base % destino.cantidad_base != 0:
        raise HTTPException(status_code=400, detail=f"La equivalencia de {_nombre(presentacion)} no es divisible")

    resultantes = cantidad * (presentacion.cantidad_base // destino.cantidad_base)

    existencias.selladas[presentacion.id_presentacion] = disponibles - cantidad

    if destino.cantidad_base == 1:
        existencias.sueltas += resultantes
    else:
        existencias.selladas[destino.id_presentacion] = existencias.selladas.get(destino.id_presentacion, 0) + resultantes

    existencias.operaciones.append(("apertura", presentacion, destino, cantidad, resultantes))


def _cadena_automatica(existencias: Existencias, presentacion: PresentacionProducto, visitadas=None) -> bool:
    """True si abrir automáticamente la presentación termina en unidades base."""
    visitadas = visitadas or set()
    if presentacion.id_presentacion in visitadas or not presentacion.apertura_automatica:
        return False
    visitadas.add(presentacion.id_presentacion)

    destino = existencias.destino(presentacion)
    if destino is None:
        return False
    if destino.cantidad_base == 1:
        return True
    return _cadena_automatica(existencias, destino, visitadas)


def asegurar_sueltas(existencias: Existencias, unidades: int, etiqueta: str) -> None:
    """Abre automáticamente (solo presentaciones con apertura_automatica)."""
    while existencias.sueltas < unidades:
        candidatas = [
            p for p in existencias.presentaciones.values()
            if p.cantidad_base > 1
            and existencias.selladas.get(p.id_presentacion, 0) > 0
            and _cadena_automatica(existencias, p)
        ]

        if not candidatas:
            raise HTTPException(status_code=400, detail=f"Stock insuficiente para {etiqueta}")

        abrir(existencias, min(candidatas, key=lambda p: p.cantidad_base))


def _asegurar_selladas(existencias: Existencias, presentacion: PresentacionProducto, cantidad: int) -> None:
    """Abre automáticamente presentaciones superiores cuyo destino es esta."""
    while existencias.selladas.get(presentacion.id_presentacion, 0) < cantidad:
        superiores = [
            p for p in existencias.presentaciones.values()
            if p.apertura_automatica
            and p.id_presentacion_destino == presentacion.id_presentacion
            and existencias.selladas.get(p.id_presentacion, 0) > 0
        ]

        if not superiores:
            return

        abrir(existencias, min(superiores, key=lambda p: p.cantidad_base))


def consumir(existencias: Existencias, presentacion: PresentacionProducto, cantidad: int) -> None:
    """Planifica la salida de 'cantidad' de una presentación."""
    if cantidad <= 0:
        raise HTTPException(status_code=400, detail="La cantidad debe ser mayor que cero")

    if presentacion.cantidad_base == 1:
        asegurar_sueltas(existencias, cantidad, _nombre(presentacion))
        existencias.sueltas -= cantidad
        existencias.operaciones.append(("salida_suelta", presentacion, cantidad, cantidad))
        return

    _asegurar_selladas(existencias, presentacion, cantidad)

    disponibles = existencias.selladas.get(presentacion.id_presentacion, 0)
    usar = min(disponibles, cantidad)

    if usar > 0:
        existencias.selladas[presentacion.id_presentacion] = disponibles - usar
        existencias.operaciones.append(("salida_sellada", presentacion, usar))

    resto = cantidad - usar
    if resto == 0:
        return

    unidades = resto * presentacion.cantidad_base

    if not presentacion.permite_armar_con_sueltas or existencias.sueltas < unidades:
        raise HTTPException(status_code=400, detail=f"Stock insuficiente para {_nombre(presentacion)}")

    existencias.sueltas -= unidades
    existencias.operaciones.append(("salida_suelta", presentacion, unidades, resto))


# ============================================================
# APLICACIÓN SOBRE LA BASE
# ============================================================

def bloquear_inventario(db: Session, id_producto: int, id_almacen: int, crear: bool = False) -> Optional[Inventario]:
    inventario = (
        db.query(Inventario)
        .filter(Inventario.id_producto == id_producto, Inventario.id_almacen == id_almacen)
        .with_for_update()
        .first()
    )

    if inventario is None and crear:
        inventario = Inventario(id_producto=id_producto, id_almacen=id_almacen, stock=0)
        db.add(inventario)
        db.flush()

    if inventario is not None:
        db.query(InventarioPresentacion).filter_by(id_inventario=inventario.id_inventario).with_for_update().all()

    return inventario


def _movimiento(db, *, inventario, presentacion, tipo, cantidad, id_usuario, motivo, tipo_stock,
                cantidad_presentacion=None, destino=None, cantidad_destino=None):
    db.add(
        MovimientoInventario(
            id_producto=inventario.id_producto,
            id_presentacion=presentacion.id_presentacion,
            tipo=tipo,
            cantidad=cantidad,
            cantidad_presentacion=cantidad_presentacion,
            factor_conversion=presentacion.cantidad_base,
            tipo_stock=tipo_stock,
            id_presentacion_destino=destino.id_presentacion if destino is not None else None,
            cantidad_destino=cantidad_destino,
            id_almacen_origen=inventario.id_almacen,
            id_usuario=id_usuario,
            motivo=motivo,
            fecha=ahora_utc(),
        )
    )


def aplicar(
    db: Session,
    inventario: Inventario,
    existencias: Existencias,
    *,
    id_usuario: int,
    motivo: str,
    tipo_salida: str = "salida",
) -> None:
    """Escribe el stock planificado y registra un movimiento por operación."""
    inventario.stock = existencias.sueltas

    filas = {
        f.id_presentacion: f
        for f in db.query(InventarioPresentacion).filter_by(id_inventario=inventario.id_inventario).all()
    }

    for id_presentacion, cantidad in existencias.selladas.items():
        fila = filas.get(id_presentacion)
        if fila is None:
            if cantidad == 0:
                continue
            fila = InventarioPresentacion(
                id_inventario=inventario.id_inventario,
                id_producto=inventario.id_producto,
                id_presentacion=id_presentacion,
                cantidad_sellada=0,
            )
            db.add(fila)
        fila.cantidad_sellada = cantidad

    for operacion in existencias.operaciones:
        tipo = operacion[0]

        if tipo == "apertura":
            _, presentacion, destino, cantidad, resultantes = operacion
            _movimiento(
                db, inventario=inventario, presentacion=presentacion, tipo="apertura",
                cantidad=cantidad * presentacion.cantidad_base, cantidad_presentacion=cantidad,
                tipo_stock="conversion", destino=destino, cantidad_destino=resultantes,
                id_usuario=id_usuario, motivo=f"Apertura. {motivo}",
            )
        elif tipo == "salida_sellada":
            _, presentacion, cantidad = operacion
            _movimiento(
                db, inventario=inventario, presentacion=presentacion, tipo=tipo_salida,
                cantidad=cantidad * presentacion.cantidad_base, cantidad_presentacion=cantidad,
                tipo_stock="sellado", id_usuario=id_usuario, motivo=motivo,
            )
        elif tipo == "salida_suelta":
            _, presentacion, unidades, cantidad_presentacion = operacion
            _movimiento(
                db, inventario=inventario, presentacion=presentacion, tipo=tipo_salida,
                cantidad=unidades, cantidad_presentacion=cantidad_presentacion,
                tipo_stock="suelto", id_usuario=id_usuario, motivo=motivo,
            )

    existencias.operaciones.clear()
    db.flush()


def obtener_presentacion(db: Session, id_presentacion: int, id_producto: Optional[int] = None) -> PresentacionProducto:
    presentacion = db.get(PresentacionProducto, id_presentacion)

    if not presentacion or (id_producto is not None and presentacion.id_producto != id_producto):
        raise HTTPException(status_code=404, detail="Presentación no encontrada")

    return presentacion


# ============================================================
# OPERACIONES DE INVENTARIO
# ============================================================

def abrir_presentacion(db: Session, *, id_presentacion: int, id_almacen: int, cantidad: int, id_usuario: int) -> Inventario:
    """Apertura manual (administrador y vendedor)."""
    if cantidad <= 0:
        raise HTTPException(status_code=400, detail="La cantidad debe ser mayor que cero")

    presentacion = obtener_presentacion(db, id_presentacion)
    inventario = bloquear_inventario(db, presentacion.id_producto, id_almacen)

    if inventario is None:
        raise HTTPException(status_code=400, detail="No hay inventario de ese producto en el almacén")

    existencias = cargar_existencias(db, inventario, presentacion.id_producto)
    abrir(existencias, presentacion, cantidad)
    aplicar(db, inventario, existencias, id_usuario=id_usuario, motivo="Apertura manual")
    return inventario


def registrar_consumo_propio(
    db: Session, *, id_presentacion: int, id_almacen: int, cantidad: int, id_usuario: int, motivo: str
) -> Inventario:
    """Consumo propio (solo administrador): descuenta sin venta ni caja."""
    if not motivo or not motivo.strip():
        raise HTTPException(status_code=400, detail="El consumo propio requiere un motivo")

    presentacion = obtener_presentacion(db, id_presentacion)
    inventario = bloquear_inventario(db, presentacion.id_producto, id_almacen)

    if inventario is None:
        raise HTTPException(status_code=400, detail="No hay inventario de ese producto en el almacén")

    existencias = cargar_existencias(db, inventario, presentacion.id_producto)
    consumir(existencias, presentacion, cantidad)
    aplicar(db, inventario, existencias, id_usuario=id_usuario,
            motivo=f"Consumo propio: {motivo.strip()}", tipo_salida="consumo_propio")
    return inventario


def ajustar_selladas(
    db: Session, *, id_presentacion: int, id_almacen: int, cantidad_sellada: int, id_usuario: int, motivo: str
) -> Inventario:
    """Ajuste manual de unidades selladas de una presentación (solo administrador)."""
    if cantidad_sellada < 0:
        raise HTTPException(status_code=400, detail="La cantidad no puede ser negativa")
    if not motivo or not motivo.strip():
        raise HTTPException(status_code=400, detail="El ajuste requiere un motivo")

    presentacion = obtener_presentacion(db, id_presentacion)
    if presentacion.cantidad_base == 1:
        raise HTTPException(status_code=400, detail="La unidad base se ajusta como stock suelto")

    inventario = bloquear_inventario(db, presentacion.id_producto, id_almacen, crear=True)
    existencias = cargar_existencias(db, inventario, presentacion.id_producto)
    anterior = existencias.selladas.get(presentacion.id_presentacion, 0)
    existencias.selladas[presentacion.id_presentacion] = cantidad_sellada
    aplicar(db, inventario, existencias, id_usuario=id_usuario, motivo=motivo)

    diferencia = cantidad_sellada - anterior
    if diferencia != 0:
        _movimiento(
            db, inventario=inventario, presentacion=presentacion, tipo="ajuste",
            cantidad=diferencia * presentacion.cantidad_base, cantidad_presentacion=abs(diferencia),
            tipo_stock="sellado", id_usuario=id_usuario,
            motivo=f"Ajuste manual: {motivo.strip()} ({anterior} -> {cantidad_sellada})",
        )
        db.flush()

    return inventario


def transferir(
    db: Session,
    *,
    id_producto: int,
    id_almacen_origen: int,
    id_almacen_destino: int,
    cantidad: int,
    id_usuario: int,
    id_presentacion: Optional[int] = None,
) -> None:
    """
    Transfiere existencias entre almacenes (administrador y vendedor).
    Sin presentación (o con la unidad base) mueve unidades sueltas; con
    una presentación sellada mueve unidades selladas (no abre ni arma).
    """
    if cantidad <= 0:
        raise HTTPException(status_code=400, detail="La cantidad debe ser mayor que cero")

    if id_almacen_origen == id_almacen_destino:
        raise HTTPException(status_code=400, detail="El almacén de origen y destino deben ser diferentes")

    presentacion = obtener_presentacion(db, id_presentacion, id_producto) if id_presentacion else None
    sellada = presentacion is not None and presentacion.cantidad_base > 1

    # Bloqueo en orden de almacén para evitar bloqueos cruzados.
    inventarios = {}
    for id_almacen in sorted((id_almacen_origen, id_almacen_destino)):
        inventarios[id_almacen] = bloquear_inventario(
            db, id_producto, id_almacen, crear=(id_almacen == id_almacen_destino)
        )

    origen = inventarios[id_almacen_origen]
    destino = inventarios[id_almacen_destino]

    if origen is None:
        raise HTTPException(status_code=400, detail="No hay inventario de ese producto en el almacén de origen")

    existencias_origen = cargar_existencias(db, origen, id_producto)
    existencias_destino = cargar_existencias(db, destino, id_producto)

    if sellada:
        disponibles = existencias_origen.selladas.get(presentacion.id_presentacion, 0)
        if disponibles < cantidad:
            raise HTTPException(
                status_code=400,
                detail=f"Existencias selladas insuficientes en el almacén de origen: {disponibles}",
            )
        existencias_origen.selladas[presentacion.id_presentacion] = disponibles - cantidad
        existencias_destino.selladas[presentacion.id_presentacion] = (
            existencias_destino.selladas.get(presentacion.id_presentacion, 0) + cantidad
        )
        unidades = cantidad * presentacion.cantidad_base
    else:
        if existencias_origen.sueltas < cantidad:
            raise HTTPException(status_code=400, detail="Stock insuficiente en el almacén de origen")
        existencias_origen.sueltas -= cantidad
        existencias_destino.sueltas += cantidad
        unidades = cantidad
        presentacion = presentacion or existencias_origen.base()

    aplicar(db, origen, existencias_origen, id_usuario=id_usuario, motivo="Transferencia")
    aplicar(db, destino, existencias_destino, id_usuario=id_usuario, motivo="Transferencia")

    db.add(
        MovimientoInventario(
            id_producto=id_producto,
            id_presentacion=presentacion.id_presentacion if presentacion else None,
            tipo="transferencia",
            cantidad=unidades,
            cantidad_presentacion=cantidad,
            factor_conversion=presentacion.cantidad_base if presentacion else 1,
            tipo_stock="sellado" if sellada else "suelto",
            id_almacen_origen=id_almacen_origen,
            id_almacen_destino=id_almacen_destino,
            id_usuario=id_usuario,
            motivo="Transferencia entre almacenes",
            fecha=ahora_utc(),
        )
    )
    db.flush()
