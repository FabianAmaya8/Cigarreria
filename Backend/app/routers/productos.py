
from decimal import Decimal, InvalidOperation
from typing import List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.permissions import require_staff
from app.database import get_db
from app.models.categorias import Categoria
from app.models.inventario import Inventario
from app.models.inventario_presentaciones import InventarioPresentacion
from app.models.marcas import Marca
from app.models.productos import Producto
from app.models.presentaciones_producto import PresentacionProducto
from app.schemas.productos import (
    CategoriaCreate,
    CategoriaResponse,
    CategoriaUpdate,
    MarcaCreate,
    MarcaResponse,
    MarcaUpdate,
    PresentacionProductoResponse,
    ProductoResponse,
)
from app.utils.file_storage import (
    guardar_imagen,
    eliminar_archivo,
)


router = APIRouter(
    prefix="/api/productos",
    tags=["Productos"]
)


# ============================================================
# CONSULTAS Y FUNCIONES AUXILIARES
# ============================================================

def _consulta_productos(db: Session):
    return (
        db.query(Producto)
        .options(
            joinedload(Producto.marca).joinedload(Marca.categoria),
            selectinload(Producto.presentaciones),
        )
    )


def _obtener_producto(
    db: Session,
    id_producto: int,
) -> Optional[Producto]:
    return (
        _consulta_productos(db)
        .filter(Producto.id_producto == id_producto)
        .first()
    )


def _stock_producto(db: Session, id_producto: int) -> int:
    stock = (
        db.query(func.coalesce(func.sum(Inventario.stock), 0))
        .filter(Inventario.id_producto == id_producto)
        .scalar()
    )

    return int(stock or 0)


def _cargar_stock_actual(
    db: Session,
    producto: Producto,
) -> Producto:
    producto.stock_actual = _stock_producto(
        db,
        producto.id_producto,
    )

    return producto


def _normalizar_codigo_barras(
    codigo_barras: Optional[str],
) -> Optional[str]:
    if codigo_barras is None:
        return None

    codigo = codigo_barras.strip()

    return codigo or None


def _validar_codigo_barras(
    db: Session,
    codigo_barras: Optional[str],
    id_presentacion: Optional[int] = None,
):
    codigo = _normalizar_codigo_barras(codigo_barras)

    if codigo is None:
        return None

    consulta = db.query(PresentacionProducto).filter(
        PresentacionProducto.codigo_barras == codigo
    )

    if id_presentacion is not None:
        consulta = consulta.filter(
            PresentacionProducto.id_presentacion != id_presentacion
        )

    if consulta.first():
        raise HTTPException(
            status_code=400,
            detail="El código de barras ya está registrado en otra presentación.",
        )

    return codigo


def _validar_marca(db: Session, id_marca: int):
    marca = (
        db.query(Marca)
        .filter(Marca.id_marca == id_marca)
        .first()
    )

    if not marca:
        raise HTTPException(
            status_code=400,
            detail="La marca seleccionada no existe.",
        )

    return marca


def _validar_precio(precio: float):
    try:
        valor = Decimal(str(precio))
    except (InvalidOperation, TypeError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="El precio de venta no es válido.",
        )

    if not valor.is_finite() or valor < 0:
        raise HTTPException(
            status_code=400,
            detail="El precio de venta no puede ser negativo.",
        )

    return valor


def _prevalidar_banderas(destino, apertura_automatica, descomponer_al_recibir, es_unidad_base) -> None:
    """Validación previa (antes de que la base de datos aplique sus CHECK)."""
    if es_unidad_base and destino:
        raise HTTPException(status_code=400, detail="La unidad base no puede tener presentación destino.")

    if (apertura_automatica or descomponer_al_recibir) and not destino:
        raise HTTPException(
            status_code=400,
            detail="La apertura automática y la descomposición requieren una presentación destino.",
        )


def _validar_reglas_presentaciones(db: Session, id_producto: int) -> None:
    """
    Reglas de presentación (REGLAS.md §5): el destino pertenece al mismo
    producto, equivale a menos unidades y divide exactamente; la unidad
    base no tiene destino; apertura automática y descomposición requieren
    destino; no hay ciclos.
    """
    presentaciones = {
        p.id_presentacion: p
        for p in db.query(PresentacionProducto).filter(PresentacionProducto.id_producto == id_producto).all()
    }

    for presentacion in presentaciones.values():
        destino_id = presentacion.id_presentacion_destino

        if presentacion.es_unidad_base and destino_id:
            raise HTTPException(status_code=400, detail="La unidad base no puede tener presentación destino.")

        if (presentacion.apertura_automatica or presentacion.descomponer_al_recibir) and not destino_id:
            raise HTTPException(
                status_code=400,
                detail=f"{presentacion.nombre}: la apertura automática y la descomposición requieren una presentación destino.",
            )

        if not destino_id:
            continue

        destino = presentaciones.get(destino_id)

        if destino is None:
            raise HTTPException(status_code=400, detail=f"{presentacion.nombre}: el destino debe ser del mismo producto.")

        if destino.cantidad_base >= presentacion.cantidad_base:
            raise HTTPException(
                status_code=400,
                detail=f"{presentacion.nombre}: el destino debe equivaler a menos unidades.",
            )

        if presentacion.cantidad_base % destino.cantidad_base != 0:
            raise HTTPException(
                status_code=400,
                detail=f"{presentacion.nombre}: la equivalencia debe ser divisible por la del destino.",
            )

    # Sin ciclos (también garantizado porque el destino siempre es menor).
    for presentacion in presentaciones.values():
        visitadas = set()
        actual = presentacion
        while actual is not None and actual.id_presentacion_destino:
            if actual.id_presentacion in visitadas:
                raise HTTPException(status_code=400, detail="Las presentaciones forman un ciclo.")
            visitadas.add(actual.id_presentacion)
            actual = presentaciones.get(actual.id_presentacion_destino)


def _validar_presentacion(
    nombre: str,
    cantidad_base: int,
    precio_venta: float,
):
    if not nombre or not nombre.strip():
        raise HTTPException(
            status_code=400,
            detail="El nombre de la presentación es obligatorio.",
        )

    if cantidad_base <= 0:
        raise HTTPException(
            status_code=400,
            detail="La cantidad base debe ser mayor que cero.",
        )

    return _validar_precio(precio_venta)


def _obtener_presentacion(
    db: Session,
    id_producto: int,
    id_presentacion: int,
) -> PresentacionProducto:
    presentacion = (
        db.query(PresentacionProducto)
        .filter(
            PresentacionProducto.id_presentacion == id_presentacion,
            PresentacionProducto.id_producto == id_producto,
        )
        .first()
    )

    if not presentacion:
        raise HTTPException(
            status_code=404,
            detail="La presentación no existe para este producto.",
        )

    return presentacion


async def _guardar_imagen_presentacion(
    imagen: Optional[UploadFile],
) -> Optional[str]:
    if not imagen:
        return None

    try:
        return await guardar_imagen(
            imagen,
            "productos/imagenes",
        )
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        )


def _eliminar_imagen_segura(ruta: Optional[str]):
    if not ruta:
        return

    try:
        eliminar_archivo(ruta)
    except Exception:
        # Un error al eliminar un archivo anterior no debe
        # revertir una operación que ya se guardó en la base.
        pass


def _manejar_error_integridad(error: IntegrityError):
    raise HTTPException(
        status_code=400,
        detail=(
            "No se pudo guardar la información. "
            "Verifica que no existan códigos de barras o nombres "
            "de presentación duplicados."
        ),
    ) from error


def _respuesta_producto(
    db: Session,
    id_producto: int,
) -> Producto:
    producto = _obtener_producto(db, id_producto)

    if not producto:
        raise HTTPException(
            status_code=404,
            detail="Producto no encontrado.",
        )

    return _cargar_stock_actual(db, producto)


# ============================================================
# LISTAR PRODUCTOS ACTIVOS
# ============================================================

@router.get(
    "/",
    response_model=List[ProductoResponse],
)
def listar_productos(
    db: Session = Depends(get_db),
):
    productos = (
        _consulta_productos(db)
        .filter(Producto.activo.is_(True))
        .all()
    )

    for producto in productos:
        _cargar_stock_actual(db, producto)

    return productos


# ============================================================
# LISTAR TODOS LOS PRODUCTOS
# ============================================================

@router.get("/sin_filtro")
def listar_productos_sin_filtro(
    db: Session = Depends(get_db),
):
    productos = _consulta_productos(db).all()

    inventarios = (
        db.query(Inventario)
        .options(joinedload(Inventario.almacen))
        .all()
    )

    stock_total_por_producto = {}
    inventario_por_producto = {}

    for inventario in inventarios:
        id_producto = inventario.id_producto

        stock_total_por_producto.setdefault(id_producto, 0)
        stock_total_por_producto[id_producto] += inventario.stock

        inventario_por_producto.setdefault(id_producto, []).append({
            "id_inventario": inventario.id_inventario,
            "id_almacen": inventario.id_almacen,
            "nombre_almacen": (
                inventario.almacen.nombre
                if inventario.almacen
                else None
            ),
            "stock": inventario.stock,
        })

    resultado = []

    for producto in productos:
        marca = producto.marca

        resultado.append({
            "id_producto": producto.id_producto,
            "nombre": producto.nombre,
            "descripcion": producto.descripcion,
            "stock_actual": stock_total_por_producto.get(
                producto.id_producto,
                0,
            ),
            "stock_minimo": producto.stock_minimo,
            "unidad_medida": producto.unidad_medida,
            "activo": producto.activo,
            "id_marca": producto.id_marca,

            "marca": (
                {
                    "id_marca": marca.id_marca,
                    "nombre": marca.nombre,
                    "categoria": (
                        {
                            "id_categoria": marca.categoria.id_categoria,
                            "nombre": marca.categoria.nombre,
                            "descripcion": marca.categoria.descripcion,
                        }
                        if marca.categoria
                        else None
                    ),
                }
                if marca
                else None
            ),

            "presentaciones": [
                {
                    "id_presentacion": presentacion.id_presentacion,
                    "id_producto": presentacion.id_producto,
                    "nombre": presentacion.nombre,
                    "cantidad_base": presentacion.cantidad_base,
                    "precio_venta": float(presentacion.precio_venta),
                    "codigo_barras": presentacion.codigo_barras,
                    "imagen": presentacion.imagen,
                    "es_unidad_base": presentacion.es_unidad_base,
                    "permite_compra": presentacion.permite_compra,
                    "permite_venta": presentacion.permite_venta,
                    "activo": presentacion.activo,
                }
                for presentacion in producto.presentaciones
            ],

            "detalle_por_almacen": inventario_por_producto.get(
                producto.id_producto,
                [],
            ),
        })

    return resultado

# ============================================================
# BUSCAR PRODUCTO POR CÓDIGO DE BARRAS
# ============================================================

@router.get(
    "/codigo/{codigo_barras}",
    response_model=ProductoResponse,
)
def obtener_producto_por_codigo(
    codigo_barras: str,
    db: Session = Depends(get_db),
):
    codigo = _normalizar_codigo_barras(codigo_barras)

    if not codigo:
        raise HTTPException(
            status_code=400,
            detail="Debes proporcionar un código de barras.",
        )

    presentacion = (
        db.query(PresentacionProducto)
        .filter(
            PresentacionProducto.codigo_barras == codigo,
            PresentacionProducto.activo.is_(True),
        )
        .first()
    )

    if not presentacion:
        raise HTTPException(
            status_code=404,
            detail="No se encontró una presentación con ese código de barras.",
        )

    producto = _respuesta_producto(
        db,
        presentacion.id_producto,
    )

    return producto


# ============================================================
# CREAR PRODUCTO
#
# Se conserva el contrato multipart/form-data anterior.
# codigo_barras, precio_venta e imagen se asignan a la
# presentación base del producto.
# ============================================================

@router.post(
    "/",
    response_model=ProductoResponse,
    dependencies=[Depends(require_staff)]
)
async def crear_producto(
    codigo_barras: str = Form(...),
    nombre: str = Form(...),
    descripcion: Optional[str] = Form(None),
    precio_venta: float = Form(...),
    stock_actual: Optional[int] = Form(None),
    stock_minimo: int = Form(...),
    unidad_medida: str = Form(...),
    activo: bool = Form(True),
    id_marca: int = Form(...),
    imagen: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    nombre = nombre.strip() if nombre else ""
    unidad_medida = unidad_medida.strip() if unidad_medida else ""

    if not nombre:
        raise HTTPException(
            status_code=400,
            detail="El nombre del producto es obligatorio.",
        )

    if not unidad_medida:
        raise HTTPException(
            status_code=400,
            detail="La unidad de medida es obligatoria.",
        )

    if stock_minimo < 0:
        raise HTTPException(
            status_code=400,
            detail="El stock mínimo no puede ser negativo.",
        )

    _validar_marca(db, id_marca)

    precio = _validar_precio(precio_venta)

    codigo = _validar_codigo_barras(
        db,
        codigo_barras,
    )

    imagen_guardada = None

    try:
        imagen_guardada = await _guardar_imagen_presentacion(imagen)

        nuevo_producto = Producto(
            nombre=nombre,
            descripcion=descripcion,
            stock_minimo=stock_minimo,
            unidad_medida=unidad_medida,
            activo=activo,
            id_marca=id_marca,
        )

        db.add(nuevo_producto)
        db.flush()

        presentacion_base = PresentacionProducto(
            id_producto=nuevo_producto.id_producto,
            nombre=unidad_medida,
            cantidad_base=1,
            precio_venta=precio,
            codigo_barras=codigo,
            imagen=imagen_guardada,
            es_unidad_base=True,
            permite_compra=True,
            permite_venta=True,
            activo=True,
        )

        db.add(presentacion_base)
        db.commit()

    except HTTPException:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    except IntegrityError as error:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        _manejar_error_integridad(error)

    except Exception:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    return _respuesta_producto(
        db,
        nuevo_producto.id_producto,
    )


# ============================================================
# ACTUALIZAR PRODUCTO
#
# Se conserva el contrato multipart/form-data anterior.
# codigo_barras, precio_venta e imagen actualizan la
# presentación base.
# ============================================================

@router.put(
    "/{id_producto}",
    response_model=ProductoResponse,
    dependencies=[Depends(require_staff)]
)
async def actualizar_producto(
    id_producto: int,
    codigo_barras: Optional[str] = Form(None),
    nombre: Optional[str] = Form(None),
    descripcion: Optional[str] = Form(None),
    precio_venta: Optional[float] = Form(None),
    stock_actual: Optional[int] = Form(None),
    stock_minimo: Optional[int] = Form(None),
    unidad_medida: Optional[str] = Form(None),
    activo: Optional[bool] = Form(None),
    id_marca: Optional[int] = Form(None),
    imagen: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    producto = (
        db.query(Producto)
        .filter(Producto.id_producto == id_producto)
        .first()
    )

    if not producto:
        raise HTTPException(
            status_code=404,
            detail="Producto no encontrado.",
        )

    presentacion_base = (
        db.query(PresentacionProducto)
        .filter(
            PresentacionProducto.id_producto == id_producto,
            PresentacionProducto.es_unidad_base.is_(True),
        )
        .first()
    )

    if not presentacion_base:
        raise HTTPException(
            status_code=400,
            detail="El producto no tiene una presentación base registrada.",
        )

    if nombre is not None:
        nombre = nombre.strip()

        if not nombre:
            raise HTTPException(
                status_code=400,
                detail="El nombre del producto no puede estar vacío.",
            )

    if unidad_medida is not None:
        unidad_medida = unidad_medida.strip()

        if not unidad_medida:
            raise HTTPException(
                status_code=400,
                detail="La unidad de medida no puede estar vacía.",
            )

    if stock_minimo is not None and stock_minimo < 0:
        raise HTTPException(
            status_code=400,
            detail="El stock mínimo no puede ser negativo.",
        )

    if id_marca is not None:
        _validar_marca(db, id_marca)

    nuevo_codigo = None

    if codigo_barras is not None:
        nuevo_codigo = _validar_codigo_barras(
            db,
            codigo_barras,
            presentacion_base.id_presentacion,
        )

    nuevo_precio = None

    if precio_venta is not None:
        nuevo_precio = _validar_precio(precio_venta)

    imagen_guardada = None
    imagen_anterior = None

    try:
        if imagen:
            imagen_guardada = await _guardar_imagen_presentacion(
                imagen,
            )

            imagen_anterior = presentacion_base.imagen
            presentacion_base.imagen = imagen_guardada

        campos_producto = {
            "nombre": nombre,
            "descripcion": descripcion,
            "stock_minimo": stock_minimo,
            "unidad_medida": unidad_medida,
            "activo": activo,
            "id_marca": id_marca,
        }

        for campo, valor in campos_producto.items():
            if valor is not None:
                setattr(producto, campo, valor)

        if codigo_barras is not None:
            presentacion_base.codigo_barras = nuevo_codigo

        if nuevo_precio is not None:
            presentacion_base.precio_venta = nuevo_precio

        if unidad_medida is not None:
            presentacion_base.nombre = unidad_medida

        db.commit()

    except HTTPException:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    except IntegrityError as error:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        _manejar_error_integridad(error)

    except Exception:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    if imagen_guardada and imagen_anterior:
        _eliminar_imagen_segura(imagen_anterior)

    return _respuesta_producto(
        db,
        id_producto,
    )


# ============================================================
# CREAR PRESENTACIÓN ADICIONAL
# ============================================================

@router.post(
    "/{id_producto}/presentaciones",
    response_model=PresentacionProductoResponse,
    dependencies=[Depends(require_staff)]
)
async def crear_presentacion(
    id_producto: int,
    nombre: str = Form(...),
    cantidad_base: int = Form(...),
    precio_venta: float = Form(...),
    codigo_barras: Optional[str] = Form(None),
    permite_compra: bool = Form(True),
    permite_venta: bool = Form(True),
    activo: bool = Form(True),
    id_presentacion_destino: Optional[int] = Form(None),
    apertura_automatica: bool = Form(False),
    descomponer_al_recibir: bool = Form(False),
    permite_armar_con_sueltas: bool = Form(False),
    imagen: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    producto = (
        db.query(Producto)
        .filter(Producto.id_producto == id_producto)
        .first()
    )

    if not producto:
        raise HTTPException(
            status_code=404,
            detail="Producto no encontrado.",
        )

    if not producto.activo:
        raise HTTPException(
            status_code=400,
            detail="No se pueden agregar presentaciones a un producto inactivo.",
        )

    nombre = nombre.strip()

    precio = _validar_presentacion(
        nombre,
        cantidad_base,
        precio_venta,
    )

    codigo = _validar_codigo_barras(
        db,
        codigo_barras,
    )

    _prevalidar_banderas(id_presentacion_destino, apertura_automatica, descomponer_al_recibir, False)

    imagen_guardada = None

    try:
        imagen_guardada = await _guardar_imagen_presentacion(imagen)

        presentacion = PresentacionProducto(
            id_producto=id_producto,
            nombre=nombre,
            cantidad_base=cantidad_base,
            precio_venta=precio,
            codigo_barras=codigo,
            imagen=imagen_guardada,
            es_unidad_base=False,
            permite_compra=permite_compra,
            permite_venta=permite_venta,
            activo=activo,
            id_presentacion_destino=id_presentacion_destino or None,
            apertura_automatica=apertura_automatica,
            descomponer_al_recibir=descomponer_al_recibir,
            permite_armar_con_sueltas=permite_armar_con_sueltas,
        )

        db.add(presentacion)
        db.flush()
        _validar_reglas_presentaciones(db, id_producto)
        db.commit()
        db.refresh(presentacion)

    except HTTPException:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    except IntegrityError as error:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        _manejar_error_integridad(error)

    except Exception:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    return presentacion


# ============================================================
# ACTUALIZAR PRESENTACIÓN
# ============================================================

@router.put(
    "/{id_producto}/presentaciones/{id_presentacion}",
    response_model=PresentacionProductoResponse,
    dependencies=[Depends(require_staff)]
)
async def actualizar_presentacion(
    id_producto: int,
    id_presentacion: int,
    nombre: Optional[str] = Form(None),
    cantidad_base: Optional[int] = Form(None),
    precio_venta: Optional[float] = Form(None),
    codigo_barras: Optional[str] = Form(None),
    permite_compra: Optional[bool] = Form(None),
    permite_venta: Optional[bool] = Form(None),
    activo: Optional[bool] = Form(None),
    # 0 quita el destino.
    id_presentacion_destino: Optional[int] = Form(None),
    apertura_automatica: Optional[bool] = Form(None),
    descomponer_al_recibir: Optional[bool] = Form(None),
    permite_armar_con_sueltas: Optional[bool] = Form(None),
    imagen: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    presentacion = _obtener_presentacion(
        db,
        id_producto,
        id_presentacion,
    )

    if nombre is not None:
        nombre = nombre.strip()

        if not nombre:
            raise HTTPException(
                status_code=400,
                detail="El nombre de la presentación no puede estar vacío.",
            )

    nueva_cantidad = (
        cantidad_base
        if cantidad_base is not None
        else presentacion.cantidad_base
    )

    nuevo_nombre = (
        nombre
        if nombre is not None
        else presentacion.nombre
    )

    nuevo_precio = (
        precio_venta
        if precio_venta is not None
        else presentacion.precio_venta
    )

    _validar_presentacion(
        nuevo_nombre,
        nueva_cantidad,
        nuevo_precio,
    )

    # La equivalencia no cambia si es la unidad base o si hay existencias
    # selladas (el stock y el historial quedarían incoherentes).
    if cantidad_base is not None and cantidad_base != presentacion.cantidad_base:
        if presentacion.es_unidad_base:
            raise HTTPException(status_code=400, detail="La unidad base siempre equivale a 1.")

        selladas = (
            db.query(func.coalesce(func.sum(InventarioPresentacion.cantidad_sellada), 0))
            .filter(InventarioPresentacion.id_presentacion == id_presentacion)
            .scalar()
        )

        if selladas:
            raise HTTPException(
                status_code=400,
                detail="No se puede cambiar la equivalencia de una presentación con existencias selladas.",
            )

    nuevo_codigo = None

    if codigo_barras is not None:
        nuevo_codigo = _validar_codigo_barras(
            db,
            codigo_barras,
            id_presentacion,
        )

    imagen_guardada = None
    imagen_anterior = None

    try:
        if imagen:
            imagen_guardada = await _guardar_imagen_presentacion(
                imagen,
            )

            imagen_anterior = presentacion.imagen
            presentacion.imagen = imagen_guardada

        if nombre is not None:
            presentacion.nombre = nombre

        if cantidad_base is not None:
            presentacion.cantidad_base = cantidad_base

        if precio_venta is not None:
            presentacion.precio_venta = _validar_precio(
                precio_venta,
            )

        if codigo_barras is not None:
            presentacion.codigo_barras = nuevo_codigo

        if permite_compra is not None:
            presentacion.permite_compra = permite_compra

        if permite_venta is not None:
            presentacion.permite_venta = permite_venta

        if activo is not None:
            presentacion.activo = activo

        _prevalidar_banderas(
            (id_presentacion_destino or None) if id_presentacion_destino is not None else presentacion.id_presentacion_destino,
            apertura_automatica if apertura_automatica is not None else presentacion.apertura_automatica,
            descomponer_al_recibir if descomponer_al_recibir is not None else presentacion.descomponer_al_recibir,
            presentacion.es_unidad_base,
        )

        if id_presentacion_destino is not None:
            presentacion.id_presentacion_destino = id_presentacion_destino or None

        if apertura_automatica is not None:
            presentacion.apertura_automatica = apertura_automatica

        if descomponer_al_recibir is not None:
            presentacion.descomponer_al_recibir = descomponer_al_recibir

        if permite_armar_con_sueltas is not None:
            presentacion.permite_armar_con_sueltas = permite_armar_con_sueltas

        db.flush()
        _validar_reglas_presentaciones(db, id_producto)
        db.commit()
        db.refresh(presentacion)

    except HTTPException:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    except IntegrityError as error:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        _manejar_error_integridad(error)

    except Exception:
        db.rollback()
        _eliminar_imagen_segura(imagen_guardada)
        raise

    if imagen_guardada and imagen_anterior:
        _eliminar_imagen_segura(imagen_anterior)

    return presentacion


# ============================================================
# CATEGORÍAS
# ============================================================

@router.get(
    "/categorias",
    response_model=List[CategoriaResponse],
)
def listar_categorias(
    db: Session = Depends(get_db),
):
    return (
        db.query(Categoria)
        .order_by(Categoria.nombre.asc())
        .all()
    )


@router.post(
    "/categorias",
    response_model=CategoriaResponse,
    dependencies=[Depends(require_staff)]
)
def crear_categoria(
    categoria: CategoriaCreate,
    db: Session = Depends(get_db),
):
    nueva = Categoria(
        **categoria.dict(),
    )

    try:
        db.add(nueva)
        db.commit()
        db.refresh(nueva)

    except IntegrityError as error:
        db.rollback()
        _manejar_error_integridad(error)

    return nueva


@router.put(
    "/categorias/{id_categoria}",
    response_model=CategoriaResponse,
    dependencies=[Depends(require_staff)]
)
def actualizar_categoria(
    id_categoria: int,
    datos: CategoriaUpdate,
    db: Session = Depends(get_db),
):
    categoria = (
        db.query(Categoria)
        .filter(Categoria.id_categoria == id_categoria)
        .first()
    )

    if not categoria:
        raise HTTPException(
            status_code=404,
            detail="Categoría no encontrada.",
        )

    cambios = datos.dict(exclude_unset=True)

    if "nombre" in cambios and cambios["nombre"] is not None:
        cambios["nombre"] = cambios["nombre"].strip()

        if not cambios["nombre"]:
            raise HTTPException(
                status_code=400,
                detail="El nombre de la categoría no puede estar vacío.",
            )

    try:
        for campo, valor in cambios.items():
            setattr(categoria, campo, valor)

        db.commit()
        db.refresh(categoria)

    except IntegrityError as error:
        db.rollback()
        _manejar_error_integridad(error)

    return categoria


# ============================================================
# MARCAS
# ============================================================

@router.get(
    "/marcas",
    response_model=List[MarcaResponse],
)
def listar_marcas(
    db: Session = Depends(get_db),
):
    return (
        db.query(Marca)
        .options(joinedload(Marca.categoria))
        .order_by(Marca.nombre.asc())
        .all()
    )


@router.post(
    "/marcas",
    response_model=MarcaResponse,
    dependencies=[Depends(require_staff)]
)
def crear_marca(
    marca: MarcaCreate,
    db: Session = Depends(get_db),
):
    categoria = (
        db.query(Categoria)
        .filter(Categoria.id_categoria == marca.id_categoria)
        .first()
    )

    if not categoria:
        raise HTTPException(
            status_code=400,
            detail="La categoría seleccionada no existe.",
        )

    nueva = Marca(
        **marca.dict(),
    )

    try:
        db.add(nueva)
        db.commit()
        db.refresh(nueva)

    except IntegrityError as error:
        db.rollback()
        _manejar_error_integridad(error)

    return (
        db.query(Marca)
        .options(joinedload(Marca.categoria))
        .filter(Marca.id_marca == nueva.id_marca)
        .first()
    )


@router.put(
    "/marcas/{id_marca}",
    response_model=MarcaResponse,
    dependencies=[Depends(require_staff)]
)
def actualizar_marca(
    id_marca: int,
    datos: MarcaUpdate,
    db: Session = Depends(get_db),
):
    marca = (
        db.query(Marca)
        .filter(Marca.id_marca == id_marca)
        .first()
    )

    if not marca:
        raise HTTPException(
            status_code=404,
            detail="Marca no encontrada.",
        )

    cambios = datos.dict(exclude_unset=True)

    if "nombre" in cambios and cambios["nombre"] is not None:
        cambios["nombre"] = cambios["nombre"].strip()

        if not cambios["nombre"]:
            raise HTTPException(
                status_code=400,
                detail="El nombre de la marca no puede estar vacío.",
            )

    if (
        "id_categoria" in cambios
        and cambios["id_categoria"] is not None
    ):
        categoria = (
            db.query(Categoria)
            .filter(
                Categoria.id_categoria == cambios["id_categoria"]
            )
            .first()
        )

        if not categoria:
            raise HTTPException(
                status_code=400,
                detail="La categoría seleccionada no existe.",
            )

    try:
        for campo, valor in cambios.items():
            setattr(marca, campo, valor)

        db.commit()

    except IntegrityError as error:
        db.rollback()
        _manejar_error_integridad(error)

    return (
        db.query(Marca)
        .options(joinedload(Marca.categoria))
        .filter(Marca.id_marca == id_marca)
        .first()
    )


# ============================================================
# OBTENER PRODUCTO POR ID
# ============================================================

@router.get(
    "/{id_producto}",
    response_model=ProductoResponse,
)
def obtener_producto(
    id_producto: int,
    db: Session = Depends(get_db),
):
    producto = _respuesta_producto(
        db,
        id_producto,
    )

    return producto
