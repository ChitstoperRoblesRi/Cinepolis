/**
 * Líneas de alimentos con cantidad, quitar y «Editar»: reabre el personalizador con las opciones actuales.
 * Lo usan el carrito, la Dulcería y el paso de alimentos de la compra de boletos.
 */
import { useState } from 'react'
import OrderLines from './OrderLines'
import ProductCustomizer from './ProductCustomizer'
import { useProducts } from '@/app/queries'
import type { CartLine } from '@/app/stores/cart'
import type { Choices } from './selection'

interface Props {
  lines: CartLine[]
  complexId: string | null
  onQuantity: (key: string, quantity: number) => void
  onReplace: (key: string, line: Omit<CartLine, 'key'>) => void
}

export default function EditableOrderLines({ lines, complexId, onQuantity, onReplace }: Props) {
  const products = useProducts(complexId)
  const [editing, setEditing] = useState<CartLine | null>(null)
  const productOf = (line: CartLine) => products.data?.find(product => product.id === line.productId)
  const product = editing ? productOf(editing) ?? null : null
  const initial = editing ? { choices: Object.fromEntries<string[]>(editing.choices.map(choice => [choice.ruleId, choice.optionIds])) satisfies Choices, quantity: editing.quantity } : null

  return (
    <>
      {/* Solo se editan los productos con opciones; los demás ya se ajustan con la cantidad. */}
      <OrderLines lines={lines} onQuantity={onQuantity} onEdit={setEditing} canEdit={line => Boolean(productOf(line)?.rules.length)} />
      <ProductCustomizer product={product} initial={initial} onClose={() => setEditing(null)}
        onAdd={line => {
          if (editing) onReplace(editing.key, line)
          setEditing(null)
        }} />
    </>
  )
}
