
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from typing import List

from datetime import datetime

from app.database import get_db

from app.models.productos import Producto
from app.models.almacenes import Almacen
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.presentaciones_producto import PresentacionProducto
from app.models.movimientos_inventario import MovimientoInventario
from app.models.usuarios import Usuario

from app.schemas.inventario import (
    InventarioCreate,
    InventarioUpdate,
    InventarioResponse,
    ProductoStockResponse,
    TransferenciaRequest
)

from app.core.permissions import ROL_ADMIN, require_admin
from app.core.security import get_current_user
from app.utils.registrar_logs import registrar_log


router = APIRouter(
    prefix="/api/inventario",
    tags=["Inventario"]
)


# =========================================================
# FUNCIONES AUXILIARES
# =========================================================

def obtener_presentacion_base(
    db: Session,
    id_producto: int
):
    return db.query(PresentacionProducto).filter(
        PresentacionProducto.id_producto == id_producto,
        PresentacionProducto.es_unidad_base.is_(True),
        PresentacionProducto.activo.is_(True)
    ).first()


def registrar_movimiento(
    db: Session,
    id_producto: int,
    tipo: str,
    cantidad: int,
    id_usuario: int,
    motivo: str,
    tipo_stock: str = "suelto",
    id_presentacion: int = None,
    factor_conversion: int = 1,
    cantidad_presentacion: int = None,
    id_almacen_origen: int = None,
    id_almacen_destino: int = None
):
    movimiento = MovimientoInventario(
        id_producto=id_producto,
        id_presentacion=id_presentacion,
        tipo=tipo,
        cantidad=cantidad,
        cantidad_presentacion=cantidad_presentacion,
        factor_conversion=factor_conversion,
        tipo_stock=tipo_stock,
        id_almacen_origen=id_almacen_origen,
        id_almacen_destino=id_almacen_destino,
        motivo=motivo,
        fecha=datetime.now(),
        id_usuario=id_usuario
    )

    db.add(movimiento)

    return movimiento


def obtener_inventarios_producto(
    db: Session,
    id_producto: int
):
    return db.query(Inventario).options(
        joinedload(Inventario.producto),
        joinedload(Inventario.almacen),
        joinedload(
            Inventario.presentaciones_selladas
        ).joinedload(
            InventarioPresentacion.presentacion
        )
    ).filter(
        Inventario.id_producto == id_producto
    ).all()


def construir_respuesta_inventario(inventario: Inventario):
    presentaciones = []

    for existencia in inventario.presentaciones_selladas:
        presentacion = existencia.presentacion

        if not presentacion:
            continue

        presentaciones.append({
            "id_presentacion": presentacion.id_presentacion,
            "nombre_presentacion": presentacion.nombre,
            "cantidad_base": presentacion.cantidad_base,
            "cantidad_sellada": existencia.cantidad_sellada,
            "codigo_barras": presentacion.codigo_barras,
            "imagen": presentacion.imagen
        })

    return {
        "id_inventario": inventario.id_inventario,
        "id_almacen": inventario.id_almacen,
        "nombre_almacen": (
            inventario.almacen.nombre
            if inventario.almacen else None
        ),
        "id_producto": inventario.id_producto,
        "nombre_producto": (
            inventario.producto.nombre
            if inventario.producto else None
        ),
        "stock": inventario.stock or 0,
        "presentaciones_selladas": presentaciones
    }


def calcular_stock_equivalente(inventarios):
    stock_suelto = 0
    stock_total = 0

    for inventario in inventarios:
        stock_suelto += inventario.stock or 0

        stock_total += inventario.stock or 0

        for existencia in inventario.presentaciones_selladas:
            presentacion = existencia.presentacion

            if not presentacion:
                continue

            stock_total += (
                existencia.cantidad_sellada
                * presentacion.cantidad_base
            )

    return stock_suelto, stock_total


# =========================================================
# LISTAR TODO EL INVENTARIO
# =========================================================

@router.get(
    "/",
    response_model=List[InventarioResponse]
)
def listar_inventario(
    db: Session = Depends(get_db)
):
    inventarios = db.query(Inventario).options(
        joinedload(Inventario.producto),
        joinedload(Inventario.almacen),
        joinedload(
            Inventario.presentaciones_selladas
        ).joinedload(
            InventarioPresentacion.presentacion
        )
    ).all()

    return [
        construir_respuesta_inventario(inventario)
        for inventario in inventarios
    ]


# =========================================================
# CONSULTAR STOCK DE UN PRODUCTO
# =========================================================

@router.get(
    "/producto/{id_producto}",
    response_model=ProductoStockResponse
)
def obtener_stock_producto(
    id_producto: int,
    db: Session = Depends(get_db)
):
    producto = db.query(Producto).filter(
        Producto.id_producto == id_producto
    ).first()

    if not producto:
        raise HTTPException(
            status_code=404,
            detail="Producto no encontrado"
        )

    inventarios = obtener_inventarios_producto(
        db,
        id_producto
    )

    stock_suelto, stock_total = calcular_stock_equivalente(
        inventarios
    )

    return {
        "id_producto": producto.id_producto,
        "nombre": producto.nombre,
        "stock_suelto": stock_suelto,
        "stock_total": stock_total,
        "detalle_por_almacen": [
            construir_respuesta_inventario(inventario)
            for inventario in inventarios
        ]
    }


# =========================================================
# TRANSFERIR STOCK ENTRE ALMACENES
# =========================================================

@router.put("/transferir-stock")
def transferir_stock(
    data: TransferenciaRequest,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    if data.cantidad <= 0:
        raise HTTPException(
            status_code=400,
            detail="La cantidad debe ser mayor que cero"
        )

    if data.id_almacen_origen == data.id_almacen_destino:
        raise HTTPException(
            status_code=400,
            detail="El almacén de origen y destino deben ser diferentes"
        )

    try:
        producto = db.query(Producto).filter(
            Producto.id_producto == data.id_producto
        ).first()

        if not producto:
            raise HTTPException(
                status_code=404,
                detail="Producto no encontrado"
            )

        almacen_origen = db.query(Almacen).filter(
            Almacen.id_almacen == data.id_almacen_origen
        ).first()

        almacen_destino = db.query(Almacen).filter(
            Almacen.id_almacen == data.id_almacen_destino
        ).first()

        if not almacen_origen or not almacen_destino:
            raise HTTPException(
                status_code=404,
                detail="Almacén no encontrado"
            )

        origen = db.query(Inventario).filter(
            Inventario.id_producto == data.id_producto,
            Inventario.id_almacen == data.id_almacen_origen
        ).with_for_update().first()

        if not origen or origen.stock < data.cantidad:
            raise HTTPException(
                status_code=400,
                detail="Stock insuficiente en el almacén de origen"
            )

        destino = db.query(Inventario).filter(
            Inventario.id_producto == data.id_producto,
            Inventario.id_almacen == data.id_almacen_destino
        ).with_for_update().first()

        if not destino:
            destino = Inventario(
                id_producto=data.id_producto,
                id_almacen=data.id_almacen_destino,
                stock=0
            )

            db.add(destino)
            db.flush()

        presentacion_base = obtener_presentacion_base(
            db,
            data.id_producto
        )

        origen.stock -= data.cantidad
        destino.stock += data.cantidad

        registrar_movimiento(
            db=db,
            id_producto=data.id_producto,
            id_presentacion=(
                presentacion_base.id_presentacion
                if presentacion_base else None
            ),
            tipo="transferencia",
            cantidad=data.cantidad,
            factor_conversion=1,
            tipo_stock="suelto",
            id_usuario=current_user.id_usuario,
            motivo="Transferencia de unidades sueltas entre almacenes",
            id_almacen_origen=data.id_almacen_origen,
            id_almacen_destino=data.id_almacen_destino
        )

        descripcion = (
            f"{producto.nombre}: {data.cantidad} unidades sueltas "
            f"transferidas de {almacen_origen.nombre} "
            f"a {almacen_destino.nombre}"
        )

        registrar_log(
            db=db,
            id_usuario=current_user.id_usuario,
            accion="Transferencia de stock",
            descripcion=descripcion,
            tabla="inventario",
            commit=False
        )

        db.flush()

        db.commit()

        inventarios = obtener_inventarios_producto(
            db,
            data.id_producto
        )

        _, stock_total = calcular_stock_equivalente(
            inventarios
        )

        return {
            "mensaje": "Transferencia realizada con éxito",
            "cantidad_transferida": data.cantidad,
            "stock_total": stock_total
        }

    except HTTPException:
        db.rollback()
        raise

    except Exception:
        db.rollback()
        raise


# =========================================================
# ACTUALIZAR STOCK SUELTO
# =========================================================

@router.put(
    "/{id_inventario}",
    response_model=InventarioResponse
)
def actualizar_stock(
    id_inventario: int,
    data: InventarioUpdate,
    db: Session = Depends(get_db),
    # Ajuste manual de inventario: solo administrador (REGLAS.md §4).
    current_user: Usuario = Depends(require_admin)
):
    if data.stock is not None and data.stock < 0:
        raise HTTPException(
            status_code=400,
            detail="El stock no puede ser negativo"
        )

    try:
        inventario = db.query(Inventario).filter(
            Inventario.id_inventario == id_inventario
        ).with_for_update().first()

        if not inventario:
            raise HTTPException(
                status_code=404,
                detail="Registro de inventario no encontrado"
            )

        stock_anterior = inventario.stock or 0

        if data.stock is not None:
            diferencia = data.stock - stock_anterior

            if diferencia != 0:
                presentacion_base = obtener_presentacion_base(
                    db,
                    inventario.id_producto
                )

                inventario.stock = data.stock

                registrar_movimiento(
                    db=db,
                    id_producto=inventario.id_producto,
                    id_presentacion=(
                        presentacion_base.id_presentacion
                        if presentacion_base else None
                    ),
                    tipo="ajuste",
                    cantidad=abs(diferencia),
                    factor_conversion=1,
                    tipo_stock="suelto",
                    id_usuario=current_user.id_usuario,
                    motivo=(
                        f"Ajuste manual de stock suelto: "
                        f"{stock_anterior} -> {data.stock}"
                    ),
                    id_almacen_origen=inventario.id_almacen
                )

                registrar_log(
                    db=db,
                    id_usuario=current_user.id_usuario,
                    accion="Actualización de stock",
                    descripcion=(
                        f"Producto {inventario.id_producto}: "
                        f"{stock_anterior} -> {data.stock} "
                        f"unidades sueltas en el almacén "
                        f"{inventario.id_almacen}"
                    ),
                    tabla="inventario",
                    commit=False
                )

        db.commit()

        inventario = db.query(Inventario).options(
            joinedload(Inventario.producto),
            joinedload(Inventario.almacen),
            joinedload(
                Inventario.presentaciones_selladas
            ).joinedload(
                InventarioPresentacion.presentacion
            )
        ).filter(
            Inventario.id_inventario == id_inventario
        ).first()

        return construir_respuesta_inventario(inventario)

    except HTTPException:
        db.rollback()
        raise

    except Exception:
        db.rollback()
        raise


# =========================================================
# CREAR REGISTRO DE INVENTARIO
# =========================================================

@router.post(
    "/",
    response_model=InventarioResponse
)
def crear_inventario(
    data: InventarioCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    if data.stock < 0:
        raise HTTPException(
            status_code=400,
            detail="El stock inicial no puede ser negativo"
        )

    # Cargar stock sin compra es un ajuste manual: solo administrador.
    if data.stock > 0 and current_user.rol != ROL_ADMIN:
        raise HTTPException(
            status_code=403,
            detail="Solo el administrador puede registrar stock inicial; el vendedor crea el registro con stock 0"
        )

    try:
        producto = db.query(Producto).filter(
            Producto.id_producto == data.id_producto
        ).first()

        if not producto:
            raise HTTPException(
                status_code=404,
                detail="Producto no encontrado"
            )

        almacen = db.query(Almacen).filter(
            Almacen.id_almacen == data.id_almacen
        ).first()

        if not almacen:
            raise HTTPException(
                status_code=404,
                detail="Almacén no encontrado"
            )

        existente = db.query(Inventario).filter(
            Inventario.id_producto == data.id_producto,
            Inventario.id_almacen == data.id_almacen
        ).first()

        if existente:
            raise HTTPException(
                status_code=400,
                detail="Ya existe un inventario para ese producto en este almacén"
            )

        nuevo = Inventario(
            id_producto=data.id_producto,
            id_almacen=data.id_almacen,
            stock=data.stock
        )

        db.add(nuevo)
        db.flush()

        if nuevo.stock > 0:
            presentacion_base = obtener_presentacion_base(
                db,
                data.id_producto
            )

            registrar_movimiento(
                db=db,
                id_producto=data.id_producto,
                id_presentacion=(
                    presentacion_base.id_presentacion
                    if presentacion_base else None
                ),
                tipo="entrada",
                cantidad=nuevo.stock,
                factor_conversion=1,
                tipo_stock="suelto",
                id_usuario=current_user.id_usuario,
                motivo="Registro de stock inicial",
                id_almacen_destino=data.id_almacen
            )

            registrar_log(
                db=db,
                id_usuario=current_user.id_usuario,
                accion="Stock inicial",
                descripcion=(
                    f"{producto.nombre}: "
                    f"{almacen.nombre} -> {nuevo.stock} "
                    f"unidades sueltas"
                ),
                tabla="inventario",
                commit=False
            )

        db.commit()

        nuevo = db.query(Inventario).options(
            joinedload(Inventario.producto),
            joinedload(Inventario.almacen),
            joinedload(
                Inventario.presentaciones_selladas
            ).joinedload(
                InventarioPresentacion.presentacion
            )
        ).filter(
            Inventario.id_inventario == nuevo.id_inventario
        ).first()

        return construir_respuesta_inventario(nuevo)

    except HTTPException:
        db.rollback()
        raise

    except Exception:
        db.rollback()
        raise
