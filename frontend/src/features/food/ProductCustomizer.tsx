/** Personalización de un producto con las reglas del catálogo (mínimo, máximo y opciones). */
import { useState } from 'react'
import { X } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import QuantityStepper from '@/shared/ui/QuantityStepper'
import { formatMoney } from '@/shared/lib/money'
import type { ModifierOption, ModifierRule, Product } from '@/domain/models'
import { defaultChoices, describe, estimateCents, fitChoices, inCategories, isComplete, maxFor, ruleProblem, toSelection, type Choices } from './selection'
import type { CartLine } from '@/app/stores/cart'
import { cx } from '@/shared/lib/cx'
import styles from './ProductCustomizer.module.css'

interface Props {
  product: Product | null
  /** Para editar una línea del carrito: sus opciones y cantidad actuales. */
  initial?: { choices: Choices; quantity: number } | null
  onClose: () => void
  onAdd: (line: Omit<CartLine, 'key'>) => void
}

export default function ProductCustomizer({ product, initial = null, onClose, onAdd }: Props) {
  const [choices, setChoices] = useState<Choices>(() => initial?.choices ?? (product ? defaultChoices(product) : {}))
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1)
  const [touched, setTouched] = useState(false)
  const editing = initial !== null

  // Al abrir otro producto (o la misma línea para editarla) se reinicia la personalización.
  const [shown, setShown] = useState(product)
  if (shown !== product) {
    setShown(product)
    if (product) {
      setChoices(initial?.choices ?? defaultChoices(product))
      setQuantity(initial?.quantity ?? 1)
      setTouched(false)
    }
  }

  const unit = product ? estimateCents(product, choices) : 0
  const ready = product ? isComplete(product, choices) : false
  const isCombo = product?.category.code === 'combos' || product?.structure === 'combo'
  const noun = isCombo ? 'combo' : 'producto'
  const quantityLabel = `Cantidad de ${noun}s`
  const addLabel = editing
    ? `Guardar cambios · ${formatMoney(unit * quantity)}`
    : `Agregar ${quantity} ${noun}${quantity === 1 ? '' : 's'} · ${formatMoney(unit * quantity)}`

  const picked = (ruleId: string) => choices[ruleId] ?? []
  /** Máximo vigente: puede bajar según otra elección, por ejemplo el tamaño de palomitas. */
  const limit = (rule: ModifierRule) => product ? maxFor(product, rule, choices) : rule.max
  /** Con varias opciones permitidas, al llegar al máximo las demás se bloquean. */
  const full = (rule: ModifierRule) => rule.max > 1 && picked(rule.id).length >= limit(rule)
  const blocked = (rule: ModifierRule, option: ModifierOption) => !option.available || (full(rule) && !picked(rule.id).includes(option.id))

  function toggle(rule: ModifierRule, optionId: string) {
    const current = choices[rule.id] ?? []
    let next: Choices | null = null
    if (rule.max === 1) next = { ...choices, [rule.id]: [optionId] }
    // En una regla obligatoria no se puede quitar la última opción: se cambia eligiendo otra.
    else if (current.includes(optionId)) next = current.length <= rule.min ? null : { ...choices, [rule.id]: current.filter(id => id !== optionId) }
    else if (current.length < limit(rule)) next = { ...choices, [rule.id]: [...current, optionId] }
    if (next && product) setChoices(fitChoices(product, next))
  }

  /** Una opción única que no es obligatoria se quita al tocarla otra vez (un radio no lo hace solo). */
  function unpick(rule: ModifierRule, optionId: string) {
    if (rule.max !== 1 || rule.min > 0 || !picked(rule.id).includes(optionId) || !product) return
    setChoices(fitChoices(product, { ...choices, [rule.id]: [] }))
  }

  function add() {
    setTouched(true)
    if (!product || !ready) return
    onAdd({
      ...toSelection(product, choices, quantity),
      name: product.name,
      detail: describe(product, choices),
      estimateCents: unit,
      requiresTicketCode: product.requiresTicketCode,
      promotional: inCategories(product.category, ['promocionales'])
    })
  }

  return (
    <BaseDialog open={!!product} label={product ? `${editing ? 'Editar' : 'Personalizar'} ${product.name}` : 'Personalizar'} onClose={onClose}
      hideClose
      footer={
        <div className={styles.footer}>
          <p className={styles.same}>
            {quantity > 1 ? `Los ${quantity} ${noun}s llevarán la misma personalización.` : `Si pides varios ${noun}s, todos llevarán la misma personalización.`}
            {' '}Si quieres sabores u opciones distintas, agrega otro {noun} por separado.
          </p>
          <div className={styles.quantity}>
            <span aria-hidden="true">{quantityLabel}</span>
            <QuantityStepper value={quantity} onChange={setQuantity} label={quantityLabel} min={1} max={10} />
          </div>
          <button type="button" className={`btn btn-primary ${styles.add}`} disabled={!product?.available} onClick={add}>{addLabel}</button>
        </div>
      }>
      {product && (
        <>
          <div className={styles.top}>
            <ProductPicture product={product} />
            <button type="button" className={styles.close} aria-label="Cerrar" onClick={onClose}><X size={20} /></button>
          </div>
          <h2 className={styles.name}>{editing ? `Editar ${product.name}` : product.name}</h2>
          <p className={styles.description}>{product.description}</p>
          {product.rules.map((rule, index) => {
            // En la primera regla (normalmente el tamaño) cada opción muestra el precio total del producto con ella,
            // como en el mostrador; si ninguna cambia el precio, no se muestra (de feature-mejoras-back).
            const prices = index === 0 ? rule.options.map(option => {
              const ids = rule.max === 1 ? [option.id] : [...new Set([...picked(rule.id), option.id])].slice(-limit(rule))
              return estimateCents(product, fitChoices(product, { ...choices, [rule.id]: ids }))
            }) : []
            const showPrices = prices.some(price => price !== product.basePriceCents)
            const problem = touched ? ruleProblem(rule, choices[rule.id] ?? [], limit(rule)) : ''
            return (
              <fieldset key={rule.id} className={styles.rule}>
                <legend>
                  {rule.title}
                  <small>{rule.min > 0 ? 'Obligatorio' : 'Opcional'}{rule.max > 1 ? ` · hasta ${limit(rule)}` : ''}</small>
                </legend>
                {rule.max === 1 && rule.min === 0 && <p className={styles.hint}>Puedes dejarlo sin elegir: toca otra vez la opción para quitarla.</p>}
                {rule.allowSplit && <p className={styles.hint}>Si eliges dos, te servimos mitad y mitad.</p>}
                {/* Con íconos, cada opción es una tarjeta vertical (ícono arriba), como las tarjetas de películas. */}
                <div className={cx(styles.options, rule.options.some(option => option.imageUrl) && styles.cards)}>
                  {rule.options.map((option, optionIndex) => {
                    const checked = picked(rule.id).includes(option.id)
                    const off = blocked(rule, option)
                    // La última opción de una regla obligatoria se ve marcada pero no se puede desmarcar.
                    const locked = checked && rule.max > 1 && picked(rule.id).length <= rule.min
                    return (
                      <label key={option.id} className={cx(styles.option, checked && styles.checked, off && styles.off)}>
                        <input type={rule.max === 1 ? 'radio' : 'checkbox'} name={rule.id} checked={checked}
                          disabled={off} aria-disabled={off || locked} title={locked ? 'Elige otra opción para cambiarla' : undefined}
                          onChange={() => toggle(rule, option.id)} onClick={() => unpick(rule, option.id)} />
                        {option.imageUrl && <OptionIcon src={option.imageUrl} />}
                        <span>{option.name}</span>
                        {showPrices
                          ? <small>{formatMoney(prices[optionIndex]!)}</small>
                          : option.extraCents > 0 && <small>+{formatMoney(option.extraCents)}</small>}
                        {!option.available && <small>Agotado</small>}
                      </label>
                    )
                  })}
                </div>
                {rule.max > 1 && (
                  <p className={styles.limit} aria-live="polite">
                    {full(rule)
                      ? `Ya elegiste ${limit(rule)} de ${limit(rule)}. Quita una opción para elegir otra.`
                      : rule.min > 0 && picked(rule.id).length <= rule.min ? `Debes elegir al menos ${rule.min}. Para cambiarla, elige otra.` : ''}
                  </p>
                )}
                {problem && <p className="field-error" role="alert">{problem}</p>}
              </fieldset>
            )
          })}
        </>
      )}
    </BaseDialog>
  )
}

/** Imagen del producto arriba de la ventana, como en el sitio oficial; sin imagen, la franja con la categoría. */
function ProductPicture({ product }: { product: Product }) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = product.imageUrl && product.imageUrl !== failed ? product.imageUrl : null
  if (src) return <img className={styles.picture} src={src} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
  return <div className={styles.banner} aria-hidden="true"><span>{product.category.name}</span></div>
}

/** Ícono de una opción; si no carga, se oculta y queda solo el nombre. */
function OptionIcon({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return <img className={styles.icon} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}
