
import re
import unicodedata
from typing import List, Literal, Optional
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.conflictos import verificar_valores_anteriores
from app.core.dispositivos import fecha_dispositivo_utc, leer_cabeceras, registrar_dispositivo
from app.core.security import get_current_user
from app.database import get_db

from app.models.compras import Compra
from app.models.detalle_compra import DetalleCompra
from app.models.pagos_compra import PagoCompra
from app.models.productos import Producto
from app.models.presentaciones_producto import PresentacionProducto
from app.models.proveedores import Proveedor
from app.models.proveedores_productos import ProveedorProducto
from app.models.usuarios import Usuario

from app.schemas.proveedores import (
    HistorialPrecioResponse,
    PresentacionProveedorResponse,
    ProductoRelacionadoResponse,
    ProveedorCompraResumen,
    ProveedorCreate,
    ProveedorDetalleResponse,
    ProveedorResponse,
    ProveedorUpdate,
    ProveedorYOResponse,
)

from app.services import terceros_service
from app.utils.registrar_logs import registrar_log


router = APIRouter(
    prefix="/api/proveedores",
    tags=["Proveedores"]
)


# =========================================================
# FUNCIONES AUXILIARES
# =========================================================

def _error_tercero_duplicado() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail="Ya existe un tercero activo para esa caja. Desactívelo antes de asignar otro."
    )


def _normalizar_nombre(nombre: Optional[str]) -> Optional[str]:
    if nombre is None:
        return None

    return nombre.strip()


# Campos que una edición sin conexión puede comparar (valores_anteriores).
CAMPOS_EDITABLES = (
    "nombre", "nit", "telefono", "correo", "direccion",
    "ciudad", "pais", "observaciones", "activo", "id_caja_tercero",
)

CODIGO_PROVEEDOR_DUPLICADO = "PROVEEDOR_DUPLICADO"


def _clave_nombre(nombre: Optional[str]) -> str:
    """Nombre para comparar: sin tildes, sin mayúsculas y con espacios simples."""
    texto = unicodedata.normalize("NFKD", nombre or "")
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return " ".join(texto.lower().split())


def _clave_nit(nit: Optional[str]) -> str:
    """NIT para comparar: solo letras y números (sin puntos, guiones ni espacios)."""
    return re.sub(r"[^0-9a-z]", "", (nit or "").lower())


def _buscar_proveedor_duplicado(db: Session, nombre: str, nit: Optional[str]) -> Optional[Proveedor]:
    """Proveedor activo con el mismo nombre normalizado o el mismo NIT."""
    clave_nombre = _clave_nombre(nombre)
    clave_nit = _clave_nit(nit)
    for proveedor in db.query(Proveedor).filter(Proveedor.activo.is_(True)).all():
        if _clave_nombre(proveedor.nombre) == clave_nombre:
            return proveedor
        if clave_nit and _clave_nit(proveedor.nit) == clave_nit:
            return proveedor
    return None


def _proveedor_por_clave(db: Session, clave: Optional[str]) -> Optional[Proveedor]:
    if not clave:
        return None
    return db.query(Proveedor).filter(Proveedor.clave_operacion == clave).first()


def _obtener_proveedor(
    db: Session,
    id_proveedor: int
) -> Proveedor:

    proveedor = (
        db.query(Proveedor)
        .filter(
            Proveedor.id_proveedor == id_proveedor
        )
        .first()
    )

    if not proveedor:
        raise HTTPException(
            status_code=404,
            detail="Proveedor no encontrado"
        )

    return proveedor


def _total_pagado_compra(
    db: Session,
    id_compra: int
) -> Decimal:

    total = (
        db.query(
            func.coalesce(
                func.sum(PagoCompra.monto),
                0
            )
        )
        .filter(
            PagoCompra.id_compra == id_compra,
            PagoCompra.estado == "registrado"
        )
        .scalar()
    )

    return Decimal(str(total or 0))


def _obtener_productos_proveedor(
    db: Session,
    id_proveedor: int
) -> List[Producto]:

    return (
        db.query(Producto)
        .join(
            ProveedorProducto,
            ProveedorProducto.id_producto == Producto.id_producto
        )
        .options(
            selectinload(Producto.presentaciones)
        )
        .filter(
            ProveedorProducto.id_proveedor == id_proveedor
        )
        .order_by(
            Producto.nombre.asc()
        )
        .all()
    )


def _serializar_producto_relacionado(
    producto: Producto
) -> ProductoRelacionadoResponse:

    presentaciones = [
        PresentacionProveedorResponse(
            id_presentacion=presentacion.id_presentacion,
            nombre=presentacion.nombre,
            cantidad_base=presentacion.cantidad_base,
            codigo_barras=presentacion.codigo_barras,
            imagen=presentacion.imagen,
            precio_venta=presentacion.precio_venta,
            activo=presentacion.activo
        )
        for presentacion in producto.presentaciones
    ]

    return ProductoRelacionadoResponse(
        id_producto=producto.id_producto,
        nombre=producto.nombre,
        activo=producto.activo,
        presentaciones=presentaciones
    )


def _serializar_proveedor_detalle(
    db: Session,
    proveedor: Proveedor
) -> ProveedorDetalleResponse:

    productos = _obtener_productos_proveedor(
        db,
        proveedor.id_proveedor
    )

    return ProveedorDetalleResponse(
        id_proveedor=proveedor.id_proveedor,
        nombre=proveedor.nombre,
        nit=proveedor.nit,
        telefono=proveedor.telefono,
        correo=proveedor.correo,
        direccion=proveedor.direccion,
        ciudad=proveedor.ciudad,
        pais=proveedor.pais,
        observaciones=proveedor.observaciones,
        activo=proveedor.activo,
        id_caja_tercero=proveedor.id_caja_tercero,
        fecha_creacion=proveedor.fecha_creacion,
        productos_relacionados=[
            _serializar_producto_relacionado(producto)
            for producto in productos
        ]
    )


# =========================================================
# PROVEEDOR ESPECIAL YO
# =========================================================

@router.get(
    "/yo",
    response_model=ProveedorYOResponse
)
def obtener_proveedor_yo(
    db: Session = Depends(get_db)
):

    proveedor = (
        db.query(Proveedor)
        .filter(
            func.upper(Proveedor.nombre) == "YO"
        )
        .first()
    )

    if not proveedor:
        raise HTTPException(
            status_code=404,
            detail="Proveedor YO no encontrado"
        )

    return proveedor


# =========================================================
# LISTAR PROVEEDORES
# =========================================================

@router.get(
    "/",
    response_model=List[ProveedorResponse]
)
def listar_proveedores(
    buscar: Optional[str] = Query(None),
    activo: Optional[bool] = Query(None),
    tipo: Optional[Literal["productos", "terceros"]] = Query(
        None,
        description=(
            "productos: solo proveedores de productos (para compras); "
            "terceros: solo terceros de Recargas y Chance; vacío: todos"
        )
    ),
    db: Session = Depends(get_db)
):

    query = db.query(Proveedor)

    if tipo == "productos":
        query = query.filter(Proveedor.id_caja_tercero.is_(None))
    elif tipo == "terceros":
        query = query.filter(Proveedor.id_caja_tercero.isnot(None))

    if buscar and buscar.strip():

        termino = f"%{buscar.strip()}%"

        query = query.filter(
            or_(
                Proveedor.nombre.ilike(termino),
                Proveedor.nit.ilike(termino),
                Proveedor.correo.ilike(termino),
                Proveedor.telefono.ilike(termino)
            )
        )

    if activo is not None:

        query = query.filter(
            Proveedor.activo.is_(activo)
        )

    return (
        query
        .order_by(Proveedor.nombre.asc())
        .all()
    )


# =========================================================
# OBTENER PROVEEDOR POR ID
# =========================================================

@router.get(
    "/{id_proveedor}",
    response_model=ProveedorDetalleResponse
)
def obtener_proveedor(
    id_proveedor: int,
    db: Session = Depends(get_db)
):

    proveedor = _obtener_proveedor(
        db,
        id_proveedor
    )

    return _serializar_proveedor_detalle(
        db,
        proveedor
    )


# =========================================================
# CREAR PROVEEDOR
# =========================================================

@router.post(
    "/",
    response_model=ProveedorResponse
)
def crear_proveedor(
    data: ProveedorCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    """
    Crea un proveedor. Desde la cola de operaciones sin conexión (con clave_operacion,
    PLAN_OFFLINE.md B1):
    - la misma clave repetida devuelve el proveedor ya creado, sin duplicarlo;
    - si ya hay un proveedor activo con el mismo nombre o NIT responde 409
      PROVEEDOR_DUPLICADO con ese proveedor, salvo crear_de_todas_formas;
    - no se pueden crear terceros (id_caja_tercero).
    """
    existente = _proveedor_por_clave(db, data.clave_operacion)
    if existente is not None:
        return existente

    nombre = _normalizar_nombre(data.nombre)

    if not nombre:
        raise HTTPException(
            status_code=400,
            detail="El nombre del proveedor es obligatorio"
        )

    fecha_dispositivo = fecha_dispositivo_utc(data.fecha_registro_dispositivo)

    if data.clave_operacion:
        if data.id_caja_tercero is not None:
            raise HTTPException(
                status_code=400,
                detail="Los terceros de Recargas y Chance solo se pueden crear con conexión"
            )
        if not data.crear_de_todas_formas:
            duplicado = _buscar_proveedor_duplicado(db, nombre, data.nit)
            if duplicado is not None:
                raise HTTPException(
                    status_code=409,
                    detail={
                        "mensaje": (
                            f"Ya existe el proveedor «{duplicado.nombre}» con el mismo nombre o NIT. "
                            "Usa el existente o confirma que quieres crearlo de todas formas."
                        ),
                        "proveedor": jsonable_encoder(ProveedorResponse.model_validate(duplicado)),
                    },
                    headers={"X-Error-Code": CODIGO_PROVEEDOR_DUPLICADO},
                )

    terceros_service.validar_asignacion_tercero(nombre, data.id_caja_tercero)

    proveedor = Proveedor(
        nombre=nombre,
        nit=data.nit,
        telefono=data.telefono,
        correo=data.correo,
        direccion=data.direccion,
        ciudad=data.ciudad,
        pais=data.pais,
        observaciones=data.observaciones,
        activo=data.activo,
        id_caja_tercero=data.id_caja_tercero,
        clave_operacion=data.clave_operacion,
        fecha_registro_dispositivo=fecha_dispositivo,
    )

    try:

        dispositivo = registrar_dispositivo(db, leer_cabeceras(request), current_user.id_usuario)
        if dispositivo is not None:
            proveedor.id_dispositivo = dispositivo.id_dispositivo

        db.add(proveedor)
        db.flush()

        registrar_log(
            db,
            current_user.id_usuario,
            "Crear proveedor",
            f"Proveedor creado: {proveedor.nombre}",
            tabla="proveedores",
            commit=False
        )

        db.commit()
        db.refresh(proveedor)

        return proveedor

    except IntegrityError:
        db.rollback()
        # Dos envíos de la misma operación a la vez: el otro ya lo creó.
        existente = _proveedor_por_clave(db, data.clave_operacion)
        if existente is not None:
            return existente
        raise _error_tercero_duplicado()

    except Exception:
        db.rollback()
        raise


# =========================================================
# ACTUALIZAR PROVEEDOR
# =========================================================

@router.put(
    "/{id_proveedor}",
    response_model=ProveedorResponse
)
def actualizar_proveedor(
    id_proveedor: int,
    data: ProveedorUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):

    proveedor = _obtener_proveedor(
        db,
        id_proveedor
    )

    # Edición hecha sin conexión: si otro dispositivo cambió algún campo → 409.
    verificar_valores_anteriores(
        proveedor, data.valores_anteriores, CAMPOS_EDITABLES, "El proveedor"
    )

    cambios = data.dict(exclude_unset=True)
    cambios.pop("valores_anteriores", None)

    if "nombre" in cambios:

        nombre = _normalizar_nombre(
            cambios["nombre"]
        )

        if not nombre:
            raise HTTPException(
                status_code=400,
                detail="El nombre del proveedor no puede estar vacío"
            )

        cambios["nombre"] = nombre

    if "id_caja_tercero" in cambios or "nombre" in cambios:
        terceros_service.validar_asignacion_tercero(
            cambios.get("nombre", proveedor.nombre),
            cambios.get("id_caja_tercero", proveedor.id_caja_tercero)
        )

    try:

        for campo, valor in cambios.items():
            setattr(proveedor, campo, valor)

        # Valida aquí el tercero activo único por caja.
        db.flush()

        if data.valores_anteriores is not None:
            # Operación de la cola: se anota la actividad del dispositivo.
            registrar_dispositivo(db, leer_cabeceras(request), current_user.id_usuario)

        registrar_log(
            db,
            current_user.id_usuario,
            "Actualizar proveedor",
            f"Proveedor actualizado: {proveedor.nombre}",
            tabla="proveedores",
            commit=False
        )

        db.commit()
        db.refresh(proveedor)

        return proveedor

    except IntegrityError:
        db.rollback()
        raise _error_tercero_duplicado()

    except Exception:
        db.rollback()
        raise


# =========================================================
# PRODUCTOS RELACIONADOS
# =========================================================

@router.get(
    "/{id_proveedor}/productos-relacionados",
    response_model=List[ProductoRelacionadoResponse]
)
def productos_relacionados_proveedor(
    id_proveedor: int,
    db: Session = Depends(get_db)
):

    _obtener_proveedor(
        db,
        id_proveedor
    )

    productos = _obtener_productos_proveedor(
        db,
        id_proveedor
    )

    return [
        _serializar_producto_relacionado(producto)
        for producto in productos
    ]


# =========================================================
# COMPRAS DEL PROVEEDOR
# =========================================================

@router.get(
    "/{id_proveedor}/compras",
    response_model=List[ProveedorCompraResumen]
)
def compras_proveedor(
    id_proveedor: int,
    db: Session = Depends(get_db)
):

    _obtener_proveedor(
        db,
        id_proveedor
    )

    compras = (
        db.query(Compra)
        .filter(
            Compra.id_proveedor == id_proveedor
        )
        .order_by(
            Compra.fecha_pedido.desc()
        )
        .all()
    )

    resultado = []

    for compra in compras:

        total_pagado = _total_pagado_compra(
            db,
            compra.id_compra
        )

        total = Decimal(str(compra.total or 0))

        saldo_pendiente = max(
            Decimal("0"),
            total - total_pagado
        )

        resultado.append(
            ProveedorCompraResumen(
                id_compra=compra.id_compra,
                fecha_pedido=compra.fecha_pedido,
                fecha_recepcion=compra.fecha_recepcion,
                fecha_entrega=compra.fecha_entrega,
                numero_factura=compra.numero_factura,
                estado_pedido=compra.estado_pedido,
                estado_recepcion=compra.estado_recepcion,
                estado_pago=compra.estado_pago,
                total=total,
                total_pagado=total_pagado,
                saldo_pendiente=saldo_pendiente
            )
        )

    return resultado


# =========================================================
# HISTORIAL DE PRECIOS
# =========================================================

@router.get(
    "/{id_proveedor}/historial-precios",
    response_model=List[HistorialPrecioResponse]
)
def historial_precios_proveedor(
    id_proveedor: int,
    db: Session = Depends(get_db)
):

    _obtener_proveedor(
        db,
        id_proveedor
    )

    filas = (
        db.query(
            Compra.id_compra,
            DetalleCompra.id_detalle_compra,
            DetalleCompra.id_producto,
            DetalleCompra.id_presentacion,
            DetalleCompra.factor_conversion,
            Producto.nombre.label("producto"),
            PresentacionProducto.nombre.label("presentacion"),
            Compra.fecha_pedido,
            Compra.fecha_recepcion,
            Compra.fecha_entrega,
            DetalleCompra.precio_pedido,
            DetalleCompra.precio_recibido,
            DetalleCompra.cantidad_solicitada,
            DetalleCompra.cantidad_recibida,
            Proveedor.nombre.label("proveedor")
        )
        .join(
            DetalleCompra,
            DetalleCompra.id_compra == Compra.id_compra
        )
        .join(
            Producto,
            Producto.id_producto == DetalleCompra.id_producto
        )
        .join(
            PresentacionProducto,
            (
                PresentacionProducto.id_presentacion
                == DetalleCompra.id_presentacion
            )
            & (
                PresentacionProducto.id_producto
                == DetalleCompra.id_producto
            )
        )
        .outerjoin(
            Proveedor,
            Proveedor.id_proveedor == Compra.id_proveedor
        )
        .filter(
            Compra.id_proveedor == id_proveedor
        )
        .order_by(
            Compra.fecha_pedido.desc()
        )
        .all()
    )

    return [
        HistorialPrecioResponse(
            id_compra=fila.id_compra,
            id_detalle_compra=fila.id_detalle_compra,
            id_producto=fila.id_producto,
            id_presentacion=fila.id_presentacion,
            factor_conversion=fila.factor_conversion,
            producto=fila.producto,
            presentacion=fila.presentacion,
            proveedor=fila.proveedor,
            fecha_pedido=fila.fecha_pedido,
            fecha_recepcion=fila.fecha_recepcion,
            fecha_entrega=fila.fecha_entrega,
            precio_pedido=fila.precio_pedido,
            precio_recibido=fila.precio_recibido,
            cantidad_solicitada=fila.cantidad_solicitada,
            cantidad_recibida=fila.cantidad_recibida
        )
        for fila in filas
    ]
