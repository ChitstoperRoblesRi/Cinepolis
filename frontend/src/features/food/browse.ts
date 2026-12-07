/**
 * Dulcería sin cine elegido: se juntan los menús de varios cines en uno solo. Cada producto aparece una vez,
 * con el precio más bajo («Desde») y la lista de cines donde está disponible, para filtrar el selector de cines.
 * Solo se muestra el menú clásico (`classicMenu`): los productos premium (baguis, crepas, café, bar…) solo se ven
 * al elegir un cine que los vende.
 */
import type { Id, Product } from '@/domain/models'
import { fromPriceCents } from './selection'

export interface MergedCatalog {
  products: Product[]
  /** Producto → cines donde está disponible, en el orden recibido. */
  offeredBy: Record<Id, Id[]>
  /** Producto → cuántos cines lo tienen en su menú, disponible o no. */
  listedBy: Record<Id, number>
}

export function mergeCatalogs(catalogs: { complexId: Id; products: Product[] }[]): MergedCatalog {
  const merged = new Map<Id, Product>()
  const offeredBy: Record<Id, Id[]> = {}
  const listedBy: Record<Id, number> = {}
  for (const { complexId, products } of catalogs) {
    for (const product of products) {
      const current = merged.get(product.id)
      listedBy[product.id] = (listedBy[product.id] ?? 0) + 1
      if (product.available) offeredBy[product.id] = [...(offeredBy[product.id] ?? []), complexId]
      if (!current) {
        merged.set(product.id, product)
        continue
      }
      // El precio que se muestra es el más bajo entre los cines donde se puede comprar.
      const cheaper = product.available && (!current.available || fromPriceCents(product) < fromPriceCents(current))
      merged.set(product.id, cheaper ? product : { ...current, available: current.available || product.available })
    }
  }
  return { products: [...merged.values()], offeredBy, listedBy }
}

/**
 * Menú clásico: los productos que tiene en su menú al menos la mitad de los cines tradicionales. En la base, el menú
 * clásico está en 11 a 17 de los 17 cines y el premium (baguis, crepas, café, bar, sushi) en 6 o menos, así que la regla
 * no depende de nombres de categoría. Mientras responden los cines, cada producto aparece al alcanzar ese mínimo.
 */
export function classicMenu(catalog: MergedCatalog, complexCount: number): Product[] {
  const minimum = Math.max(1, Math.ceil(complexCount / 2))
  return catalog.products.filter(product => (catalog.listedBy[product.id] ?? 0) >= minimum)
}
