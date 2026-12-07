
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import aliased
from typing import List, Optional

from datetime import date, datetime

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
    TransferenciaRequest,
    AperturaRequest,
    ConsumoPropioRequest,
    AjusteSelladasRequest,
    MovimientosInventarioResponse,
    ConsumoPropioResumenResponse,
)

from app.services import inventario_service
from app.core.permissions import ROL_ADMIN, require_admin
from app.core.security import get_current_user
from app.core.tiempo import rango_utc_de_dias_negocio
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
# REGISTRO DE MOVIMIENTOS (solo consulta)
# =========================================================

TIPOS_MOVIMIENTO = {"entrada", "salida", "ajuste", "transferencia", "apertura", "consumo_propio"}

# Las aperturas automáticas que provoca un consumo propio llevan este motivo
# (inventario_service.aplicar antepone "Apertura. " al motivo del consumo).
PREFIJO_APERTURA_CONSUMO = "Apertura. Consumo propio:"


def ocultar_consumo_propio(consulta):
    """
    El vendedor no ve el consumo propio (REGLAS §5): ni sus salidas ni las
    aperturas automáticas que generó, como si la operación no existiera.
    """
    return consulta.filter(
        MovimientoInventario.tipo != "consumo_propio",
        or_(
            MovimientoInventario.tipo != "apertura",
            MovimientoInventario.motivo.is_(None),
            ~MovimientoInventario.motivo.like(f"{PREFIJO_APERTURA_CONSUMO}%"),
        ),
    )


@router.get("/movimientos", response_model=MovimientosInventarioResponse)
def listar_movimientos(
    desde: Optional[date] = Query(None, description="Día del negocio inicial (incluido)"),
    hasta: Optional[date] = Query(None, description="Día del negocio final (incluido)"),
    id_producto: Optional[int] = None,
    id_presentacion: Optional[int] = None,
    tipo: Optional[str] = None,
    id_almacen: Optional[int] = Query(None, description="Almacén de origen o de destino"),
    id_usuario: Optional[int] = None,
    buscar: Optional[str] = Query(None, max_length=100, description="Nombre del producto o de la presentación"),
    pagina: int = Query(1, ge=1),
    limite: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    """
    Movimientos de inventario con filtros, del más reciente al más antiguo.
    Para el vendedor el consumo propio no existe: no aparece ni es un tipo válido.
    """
    es_admin = current_user.rol == ROL_ADMIN
    if tipo and (tipo not in TIPOS_MOVIMIENTO or (tipo == "consumo_propio" and not es_admin)):
        raise HTTPException(status_code=400, detail="Tipo de movimiento no válido")

    if desde and hasta and desde > hasta:
        raise HTTPException(status_code=400, detail="La fecha inicial no puede ser mayor que la final")

    PresentacionDestino = aliased(PresentacionProducto)
    # Presentación base del producto: su imagen se usa cuando el movimiento
    # no tiene presentación o la presentación no tiene imagen.
    PresentacionBase = aliased(PresentacionProducto)
    AlmacenOrigen = aliased(Almacen)
    AlmacenDestino = aliased(Almacen)

    consulta = (
        db.query(
            MovimientoInventario,
            Producto.nombre.label("producto"),
            PresentacionProducto.nombre.label("presentacion"),
            func.coalesce(PresentacionProducto.imagen, PresentacionBase.imagen).label("imagen"),
            PresentacionDestino.nombre.label("presentacion_destino"),
            AlmacenOrigen.nombre.label("almacen_origen"),
            AlmacenDestino.nombre.label("almacen_destino"),
            Usuario.nombre.label("usuario"),
            Usuario.imagen.label("imgUsuario"),
        )
        .outerjoin(Producto, Producto.id_producto == MovimientoInventario.id_producto)
        .outerjoin(PresentacionProducto, PresentacionProducto.id_presentacion == MovimientoInventario.id_presentacion)
        .outerjoin(PresentacionDestino, PresentacionDestino.id_presentacion == MovimientoInventario.id_presentacion_destino)
        .outerjoin(PresentacionBase, and_(
            PresentacionBase.id_producto == MovimientoInventario.id_producto,
            PresentacionBase.es_unidad_base.is_(True),
        ))
        .outerjoin(AlmacenOrigen, AlmacenOrigen.id_almacen == MovimientoInventario.id_almacen_origen)
        .outerjoin(AlmacenDestino, AlmacenDestino.id_almacen == MovimientoInventario.id_almacen_destino)
        .outerjoin(Usuario, Usuario.id_usuario == MovimientoInventario.id_usuario)
    )

    if not es_admin:
        consulta = ocultar_consumo_propio(consulta)
    if desde or hasta:
        inicio, fin = rango_utc_de_dias_negocio(desde or hasta, hasta or desde)
        consulta = consulta.filter(MovimientoInventario.fecha >= inicio, MovimientoInventario.fecha < fin)
    if id_producto:
        consulta = consulta.filter(MovimientoInventario.id_producto == id_producto)
    if id_presentacion:
        consulta = consulta.filter(or_(
            MovimientoInventario.id_presentacion == id_presentacion,
            MovimientoInventario.id_presentacion_destino == id_presentacion,
        ))
    if tipo:
        consulta = consulta.filter(MovimientoInventario.tipo == tipo)
    if id_almacen:
        consulta = consulta.filter(or_(
            MovimientoInventario.id_almacen_origen == id_almacen,
            MovimientoInventario.id_almacen_destino == id_almacen,
        ))
    if id_usuario:
        consulta = consulta.filter(MovimientoInventario.id_usuario == id_usuario)
    if buscar and buscar.strip():
        # Se escapan los comodines para buscar el texto tal cual.
        texto = buscar.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        patron = f"%{texto}%"
        consulta = consulta.filter(or_(
            Producto.nombre.like(patron, escape="\\"),
            PresentacionProducto.nombre.like(patron, escape="\\"),
        ))

    total = consulta.order_by(None).count()
    filas = (
        consulta
        .order_by(MovimientoInventario.fecha.desc(), MovimientoInventario.id_movimiento.desc())
        .offset((pagina - 1) * limite)
        .limit(limite)
        .all()
    )

    items = []
    for movimiento, producto, presentacion, imagen, presentacion_destino, almacen_origen, almacen_destino, usuario, img_usuario in filas:
        items.append({
            "id_movimiento": movimiento.id_movimiento,
            "fecha": movimiento.fecha,
            "tipo": movimiento.tipo,
            "tipo_stock": movimiento.tipo_stock,
            "cantidad": movimiento.cantidad,
            "cantidad_presentacion": movimiento.cantidad_presentacion,
            "factor_conversion": movimiento.factor_conversion,
            "id_producto": movimiento.id_producto,
            "producto": producto,
            "id_presentacion": movimiento.id_presentacion,
            "presentacion": presentacion,
            "imagen": imagen,
            "presentacion_destino": presentacion_destino,
            "cantidad_destino": movimiento.cantidad_destino,
            "id_almacen_origen": movimiento.id_almacen_origen,
            "almacen_origen": almacen_origen,
            "id_almacen_destino": movimiento.id_almacen_destino,
            "almacen_destino": almacen_destino,
            "id_detalle_compra": movimiento.id_detalle_compra,
            "motivo": movimiento.motivo,
            "id_usuario": movimiento.id_usuario,
            "usuario": usuario,
            "imgUsuario": img_usuario,
        })

    return {"total": total, "pagina": pagina, "limite": limite, "items": items}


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
    try:
        inventario_service.transferir(
            db,
            id_producto=data.id_producto,
            id_almacen_origen=data.id_almacen_origen,
            id_almacen_destino=data.id_almacen_destino,
            cantidad=data.cantidad,
            id_usuario=current_user.id_usuario,
            id_presentacion=data.id_presentacion,
        )

        registrar_log(
            db=db,
            id_usuario=current_user.id_usuario,
            accion="Transferencia de stock",
            descripcion=(
                f"Transferencia de {data.cantidad} del producto {data.id_producto} "
                f"(presentación {data.id_presentacion or 'base'}) del almacén "
                f"{data.id_almacen_origen} al {data.id_almacen_destino}"
            ),
            tabla="inventario",
            commit=False
        )

        db.commit()

        _, stock_total = calcular_stock_equivalente(
            obtener_inventarios_producto(db, data.id_producto)
        )

        return {
            "mensaje": "Transferencia realizada con éxito",
            "cantidad_transferida": data.cantidad,
            "stock_total": stock_total
        }

    except Exception:
        db.rollback()
        raise


# =========================================================
# APERTURA MANUAL (ADMINISTRADOR Y VENDEDOR)
# =========================================================

@router.post("/apertura", response_model=InventarioResponse)
def abrir_presentacion(
    data: AperturaRequest,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user)
):
    """Abre presentaciones selladas y las convierte en su destino."""
    try:
        inventario = inventario_service.abrir_presentacion(
            db,
            id_presentacion=data.id_presentacion,
            id_almacen=data.id_almacen,
            cantidad=data.cantidad,
            id_usuario=current_user.id_usuario,
        )
        registrar_log(db, current_user.id_usuario, "Apertura de presentación",
                      f"Apertura de {data.cantidad} de la presentación {data.id_presentacion}",
                      tabla="inventario", commit=False)
        db.commit()
        db.refresh(inventario)
        return construir_respuesta_inventario(inventario)
    except Exception:
        db.rollback()
        raise


# =========================================================
# CONSUMO PROPIO (SOLO ADMINISTRADOR)
# =========================================================

@router.get("/consumo-propio/resumen", response_model=ConsumoPropioResumenResponse)
def resumen_consumo_propio(
    desde: Optional[date] = Query(None, description="Día del negocio inicial (incluido)"),
    hasta: Optional[date] = Query(None, description="Día del negocio final (incluido)"),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(require_admin),
):
    """
    Consumo por producto y presentación: cantidad de la presentación, unidades base
    y registros (las aperturas no cuentan como consumo). La imagen es la de la
    presentación o, si no tiene, la de la unidad base del producto.
    """
    if desde and hasta and desde > hasta:
        raise HTTPException(status_code=400, detail="La fecha inicial no puede ser mayor que la final")

    consulta = (
        db.query(
            MovimientoInventario.id_producto,
            Producto.nombre,
            Producto.unidad_medida,
            MovimientoInventario.id_presentacion,
            PresentacionProducto.nombre,
            PresentacionProducto.imagen,
            func.coalesce(func.sum(MovimientoInventario.cantidad_presentacion), 0),
            func.coalesce(func.sum(MovimientoInventario.cantidad), 0),
            func.count(MovimientoInventario.id_movimiento),
        )
        .outerjoin(Producto, Producto.id_producto == MovimientoInventario.id_producto)
        .outerjoin(PresentacionProducto, PresentacionProducto.id_presentacion == MovimientoInventario.id_presentacion)
        .filter(MovimientoInventario.tipo == "consumo_propio")
    )
    if desde or hasta:
        inicio, fin = rango_utc_de_dias_negocio(desde or hasta, hasta or desde)
        consulta = consulta.filter(MovimientoInventario.fecha >= inicio, MovimientoInventario.fecha < fin)

    filas = (
        consulta
        .group_by(
            MovimientoInventario.id_producto, Producto.nombre, Producto.unidad_medida,
            MovimientoInventario.id_presentacion, PresentacionProducto.nombre, PresentacionProducto.imagen,
        )
        .order_by(func.sum(MovimientoInventario.cantidad).desc())
        .all()
    )

    # Respaldo de imagen: la de la unidad base de cada producto sin imagen propia.
    sin_imagen = {fila[0] for fila in filas if not fila[5] and fila[0]}
    imagen_base = {}
    if sin_imagen:
        imagen_base = dict(
            db.query(PresentacionProducto.id_producto, PresentacionProducto.imagen)
            .filter(
                PresentacionProducto.id_producto.in_(sin_imagen),
                PresentacionProducto.es_unidad_base.is_(True),
                PresentacionProducto.imagen.isnot(None),
            )
            .all()
        )

    productos = [
        {"id_producto": id_producto, "producto": nombre, "unidad_medida": unidad,
         "id_presentacion": id_presentacion, "presentacion": presentacion,
         "imagen": imagen or imagen_base.get(id_producto),
         "cantidad_presentacion": int(cantidad_presentacion or 0),
         "unidades": int(unidades or 0), "registros": int(registros or 0)}
        for id_producto, nombre, unidad, id_presentacion, presentacion, imagen,
            cantidad_presentacion, unidades, registros in filas
    ]
    return {
        "registros": sum(p["registros"] for p in productos),
        "unidades": sum(p["unidades"] for p in productos),
        "productos": productos,
    }


@router.post("/consumo-propio", response_model=InventarioResponse)
def consumo_propio(
    data: ConsumoPropioRequest,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(require_admin)
):
    """Descuenta inventario sin venta ni movimiento de caja."""
    try:
        inventario = inventario_service.registrar_consumo_propio(
            db,
            id_presentacion=data.id_presentacion,
            id_almacen=data.id_almacen,
            cantidad=data.cantidad,
            id_usuario=current_user.id_usuario,
            motivo=data.motivo,
        )
        registrar_log(db, current_user.id_usuario, "Consumo propio",
                      f"Consumo propio de {data.cantidad} de la presentación {data.id_presentacion}: {data.motivo}",
                      tabla="inventario", commit=False)
        db.commit()
        db.refresh(inventario)
        return construir_respuesta_inventario(inventario)
    except Exception:
        db.rollback()
        raise


# =========================================================
# AJUSTE DE UNIDADES SELLADAS (SOLO ADMINISTRADOR)
# =========================================================

@router.put("/selladas", response_model=InventarioResponse)
def ajustar_selladas(
    data: AjusteSelladasRequest,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(require_admin)
):
    try:
        inventario = inventario_service.ajustar_selladas(
            db,
            id_presentacion=data.id_presentacion,
            id_almacen=data.id_almacen,
            cantidad_sellada=data.cantidad_sellada,
            id_usuario=current_user.id_usuario,
            motivo=data.motivo,
        )
        registrar_log(db, current_user.id_usuario, "Ajuste de selladas",
                      f"Ajuste de la presentación {data.id_presentacion} a {data.cantidad_sellada}: {data.motivo}",
                      tabla="inventario", commit=False)
        db.commit()
        db.refresh(inventario)
        return construir_respuesta_inventario(inventario)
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

def tiene_historial_en_almacen(db: Session, id_producto: int, id_almacen: int) -> bool:
    """
    True si el producto ya tuvo movimientos de inventario en ese almacén
    (como origen o destino). Los movimientos sin almacén también cuentan:
    no se puede saber de dónde eran, así que no se trata como nuevo.
    """
    return db.query(MovimientoInventario.id_movimiento).filter(
        MovimientoInventario.id_producto == id_producto,
        or_(
            MovimientoInventario.id_almacen_origen == id_almacen,
            MovimientoInventario.id_almacen_destino == id_almacen,
            and_(
                MovimientoInventario.id_almacen_origen.is_(None),
                MovimientoInventario.id_almacen_destino.is_(None)
            )
        )
    ).first() is not None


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

        # El vendedor solo puede cargar el stock inicial de un producto que
        # nunca estuvo en este almacén (sin registro ni movimientos). Con
        # historial, cargar unidades sería un ajuste manual: solo administrador.
        if (
            data.stock > 0
            and current_user.rol != ROL_ADMIN
            and tiene_historial_en_almacen(db, data.id_producto, data.id_almacen)
        ):
            raise HTTPException(
                status_code=403,
                detail=(
                    "Este producto ya tuvo movimientos en este almacén: no es un "
                    "producto nuevo. Créalo con 0 unidades y pide un ajuste al administrador."
                )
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

    except IntegrityError:
        # Otro usuario creó el registro al mismo tiempo (único por
        # producto y almacén).
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Ya existe un inventario para ese producto en este almacén"
        )

    except HTTPException:
        db.rollback()
        raise

    except Exception:
        db.rollback()
        raise
