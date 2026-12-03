export interface ImagenProducto {
  id: number
  url: string
  url_thumb: string | null
  url_medium: string | null
  es_principal: boolean
  orden: number
}

export interface ProductoCategoria {
  id: number
  nombre: string
}

export interface Proveedor {
  id: number
  nombre: string
  estado: string
}

export interface Producto {
  id: number
  sku: string
  nombre: string
  nombre_completo: string
  descripcion: string | null
  especificaciones: string | null
  marca: string | null
  color: string | null
  proveedor_id: number | null
  proveedor: Proveedor | null
  precio_compra: number
  precio_venta: number
  precio_oferta: number | null
  estado: 'activo' | 'inactivo'
  stock: number
  stock_minimo: number
  codigo_barras: string | null
  ubicacion: string | null
  garantia: string | null
  categorias: ProductoCategoria[]
  imagenes: ImagenProducto[]
  notas_internas?: string | null
  grupo_variante?: string | null
  atributos?: ProductoAtributo[]
  created_at?: string | null
  updated_at?: string | null
}

export interface ProductoAtributo {
  id?: number
  nombre: string
  valor: string
  /**
   * Si el atributo se anexa al nombre del producto.
   *
   * Ausente equivale a `true`, que es como se comportó siempre. En `false` el
   * atributo solo distingue la variante en el selector de la tienda y el nombre
   * se escribe a mano: es lo que permite que una licencia se llame "Office 2016
   * Professional Plus" y su miniatura diga solo "2016".
   */
  en_nombre?: boolean
}

export interface ProductoFiltros {
  search?: string
  estado?: string
  /** Uno o varios ids separados por coma ("3" o "3,7,12"). Criterio OR. */
  categoria_id?: string
  /** Uno o varios ids separados por coma. Criterio OR. */
  proveedor_id?: string
  stock?: string
  sort?: string
  grupo_variante?: string
  /** `sin`: los que no traen código, para etiquetarlos de una vez. */
  codigo_barras?: 'sin' | 'con'
  page?: number
  per_page?: number
}

export interface ProductoCounts {
  total: number
  activos: number
  inactivos: number
  stock_bajo: number
  agotados: number
  en_oferta: number
}

// Opción de un select poblado desde el backend (sucursales, vendedores, usuarios…).
// La API devuelve esta misma forma en ventas, auditoría y reportes.
export interface OpcionCatalogo {
  id: number
  nombre: string
}

// Estructura del paginador de Laravel
export interface Paginado<T> {
  data: T[]
  current_page: number
  last_page: number
  per_page: number
  total: number
  from: number | null
  to: number | null
}

export interface ProductosResponse {
  success: boolean
  productos: Paginado<Producto>
  counts: ProductoCounts
}
