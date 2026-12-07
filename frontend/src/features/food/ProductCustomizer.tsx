/** Personalización de un producto con las reglas del catálogo (mínimo, máximo y opciones). */
import { useState } from 'react'
import { Utensils, X } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import QuantityStepper from '@/shared/ui/QuantityStepper'
import { formatMoney } from '@/shared/lib/money'
import type { ModifierOption, ModifierRule, Product } from '@/domain/models'
import { changeChoices, defaultChoices, describe, estimateCents, fitChoices, inCategories, isComboProduct, isComplete, maxFor, ruleProblem, toSelection, type Choices } from './selection'
import type { CartLine } from '@/app/stores/cart'
import { cx } from '@/shared/lib/cx'
import { normalizeText } from '@/shared/lib/text'
import styles from './ProductCustomizer.module.css'

interface Props {
  product: Product | null
  /** Para editar una línea del carrito: sus opciones y cantidad actuales. */
  initial?: { choices: Choices; quantity: number } | null
  onClose: () => void
  onAdd: (line: Omit<CartLine, 'key'>) => void
}

export default function ProductCustomizer({ product, initial = null, onClose, onAdd }: Props) {
  const defaults = product ? defaultChoices(product) : {}
  const [choices, setChoices] = useState<Choices>(() => product && initial ? fitChoices(product, initial.choices) : defaults)
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1)
  const [touched, setTouched] = useState(false)
  const editing = initial !== null

  // Al abrir otro producto (o la misma línea para editarla) se reinicia la personalización.
  const [shown, setShown] = useState(product)
  if (shown !== product) {
    setShown(product)
    if (product) {
      setChoices(initial ? fitChoices(product, initial.choices) : defaults)
      setQuantity(initial?.quantity ?? 1)
      setTouched(false)
    }
  }

  const unit = product ? estimateCents(product, choices) : 0
  const ready = product ? isComplete(product, choices) : false
  // La estructura importada también llama «combo» a individuales configurables como las palomitas.
  const isCombo = product && isComboProduct(product)
  const showUnavailable = isCombo || (product &&
    (product.structure === 'combo' || inCategories(product.category, ['clásicos'])))
  const presentationOnly = product && inCategories(product.category, ['para compartir']) &&
    /^maxicombo (?:familiar|m&m)/i.test(normalizeText(product.name))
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
    let next: string[] | null = null
    if (rule.max === 1) next = [optionId]
    // En una regla obligatoria no se puede quitar la última opción: se cambia eligiendo otra.
    else if (current.includes(optionId)) next = current.length <= rule.min ? null : current.filter(id => id !== optionId)
    else if (current.length < limit(rule)) next = [...current, optionId]
    if (next && product) setChoices(changeChoices(product, choices, rule, next))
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
            // En estos maxicombos el dulce incluido se personaliza en un solo selector.
            // La opción fija sigue en la selección enviada al carrito.
            if (presentationOnly && rule.kind === 'size' && rule.title.startsWith('Dulce:') &&
              rule.options.length === 1 && rule.options[0]?.available && rule.options[0].extraCents === 0 &&
              picked(rule.id).includes(rule.options[0].id) &&
              product.rules.some(other => other.kind === 'flavor' && other.title.startsWith('Dulce:'))) return null
            const preferred = defaults[rule.id] ?? []
            const options = showUnavailable ? [...rule.options].sort((a, b) => Number(b.available) - Number(a.available) ||
              Number(preferred.includes(b.id)) - Number(preferred.includes(a.id))) : rule.options.filter(option => option.available)
            const cards = options.some(option => option.imageUrl) || Boolean(isCombo && rule.kind === 'flavor')
            if (!isCombo && !options.length && rule.min === 0) return null
            const showPrices = index === 0 && options.some(option => option.available && option.extraCents !== 0)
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
                <div className={cx(styles.options, cards && styles.cards)}>
                  {options.map(option => {
                    const sizePrices = option.extraCentsByOption && product.rules
                      .filter(item => item.kind === 'size')
                      .flatMap(item => item.options)
                      .filter(size => size.available && option.extraCentsByOption?.[size.id] !== undefined)
                      .map(size => ({ name: size.name, amount: option.extraCentsByOption![size.id]! }))
                    const hidePrice = isCombo && /^agua ciel®?\s+1[.,]2\s*l(?:t)?$/i.test(option.name.trim())
                    const checked = picked(rule.id).includes(option.id)
                    const off = blocked(rule, option)
                    // La última opción de una regla obligatoria se ve marcada pero no se puede desmarcar.
                    const locked = checked && rule.max > 1 && picked(rule.id).length <= rule.min
                    return (
                      <label key={option.id} className={cx(styles.option, checked && styles.checked, off && styles.off)}>
                        <input type={rule.max === 1 ? 'radio' : 'checkbox'} name={rule.id} checked={checked}
                          disabled={off} aria-disabled={off || locked} title={locked ? 'Elige otra opción para cambiarla' : undefined}
                          onChange={() => toggle(rule, option.id)} onClick={() => unpick(rule, option.id)} />
                        {cards && <OptionIcon src={option.imageUrl} name={option.name} />}
                        <span>{option.name}</span>
                        {option.available && !hidePrice && (sizePrices?.length
                          ? <small>{sizePrices.map(({ name, amount }) => `${name} +${formatMoney(amount)}`).join(' · ')}</small>
                          : showPrices
                            ? <small>{formatMoney(product.basePriceCents + option.extraCents)}</small>
                            : option.extraCents > 0 && <small>+{formatMoney(option.extraCents)}</small>)}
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

function OptionIcon({ src, name }: { src?: string | null; name: string }) {
  const [failed, setFailed] = useState<string[]>([])
  // Foto del SKU 275. Algunas importaciones del Combo Clásico omiten la URL.
  const bottle = /^agua ciel®?\s+1\s*(?:lt|l)$/i.test(name.trim())
    ? 'https://foods-static-content.cinepolis.com/redesign/MX/menus/tradicional/agua_1000_small.png' : null
  const picture = [src, bottle].find(url => url && !failed.includes(url))
  if (!picture) return <Utensils className={styles.icon} aria-hidden="true" />
  return <img className={styles.icon} src={picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(previous => [...previous, picture])} />
}
