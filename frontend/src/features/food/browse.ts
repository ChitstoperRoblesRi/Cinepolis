/**
 * Dulcería sin cine elegido: se juntan los menús de varios cines en uno solo. Cada producto aparece una vez,
 * con el precio más bajo («Desde») y la lista de cines donde está disponible, para filtrar el selector de cines.
 */
import type { Id, Product } from '@/domain/models'

export interface MergedCatalog {
  products: Product[]
  /** Producto → cines donde está disponible, en el orden recibido. */
  offeredBy: Record<Id, Id[]>
}

export function mergeCatalogs(catalogs: { complexId: Id; products: Product[] }[]): MergedCatalog {
  const merged = new Map<Id, Product>()
  const offeredBy: Record<Id, Id[]> = {}
  for (const { complexId, products } of catalogs) {
    for (const product of products) {
      const current = merged.get(product.id)
      if (product.available) offeredBy[product.id] = [...(offeredBy[product.id] ?? []), complexId]
      if (!current) {
        merged.set(product.id, product)
        continue
      }
      // El precio que se muestra es el más bajo entre los cines donde se puede comprar.
      const cheaper = product.available && (!current.available || product.basePriceCents < current.basePriceCents)
      merged.set(product.id, cheaper ? product : { ...current, available: current.available || product.available })
    }
  }
  return { products: [...merged.values()], offeredBy }
}
