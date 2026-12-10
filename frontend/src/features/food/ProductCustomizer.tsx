/**
 * Personalización de un producto con las reglas del catálogo (mínimo, máximo y opciones).
 * Los combos se personalizan por producto: la vista «Tu combo» lista lo que incluye (con «Editar» para cada uno) y
 * permite agregarlo tal cual o «Personalizar paso a paso», un paso por producto con algo que elegir. «Atrás» deshace
 * lo cambiado en el paso actual; «Cancelar», lo cambiado al editar un producto.
 */
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Utensils, X } from 'lucide-react'
import BaseDialog from '@/shared/ui/BaseDialog'
import QuantityStepper from '@/shared/ui/QuantityStepper'
import { formatMoney } from '@/shared/lib/money'
import type { ModifierOption, ModifierRule, Product } from '@/domain/models'
import { changeChoices, defaultChoices, describe, estimateCents, fitChoices, inCategories, isComboProduct, isComplete, maxFor, ruleApplies, ruleProblem, toSelection, type Choices } from './selection'
import type { CartLine } from '@/app/stores/cart'
import { comboParts, describePart, splitRuleTitle, type ComboPart } from './comboParts'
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

/** Vista de un combo: la lista de sus productos, el paso a paso o la edición de un solo producto. */
type ComboView =
  | { kind: 'summary' }
  | { kind: 'steps'; step: number; snapshot: Choices }
  | { kind: 'part'; index: number; snapshot: Choices }

export default function ProductCustomizer({ product, initial = null, onClose, onAdd }: Props) {
  const defaults = product ? defaultChoices(product) : {}
  const [choices, setChoices] = useState<Choices>(() => product && initial ? fitChoices(product, initial.choices) : defaults)
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1)
  const [touched, setTouched] = useState(false)
  const [view, setView] = useState<ComboView>({ kind: 'summary' })
  const editing = initial !== null

  // Al abrir otro producto (o la misma línea para editarla) se reinicia la personalización.
  const [shown, setShown] = useState(product)
  if (shown !== product) {
    setShown(product)
    if (product) {
      setChoices(initial ? fitChoices(product, initial.choices) : defaults)
      setQuantity(initial?.quantity ?? 1)
      setTouched(false)
      setView({ kind: 'summary' })
    }
  }

  const unit = product ? estimateCents(product, choices) : 0
  const ready = product ? isComplete(product, choices) : false
  // La estructura importada también llama «combo» a individuales configurables como las palomitas.
  const isCombo = Boolean(product && isComboProduct(product))
  const presentationOnly = product && inCategories(product.category, ['para compartir']) &&
    /^maxicombo (?:familiar|m&m)/i.test(normalizeText(product.name))
  const noun = isCombo ? 'combo' : 'producto'
  const quantityLabel = `Cantidad de ${noun}s`
  const addLabel = editing
    ? `Guardar cambios · ${formatMoney(unit * quantity)}`
    : `Agregar ${quantity} ${noun}${quantity === 1 ? '' : 's'} · ${formatMoney(unit * quantity)}`

  // Combos: sus productos y, de ellos, los que tienen algo que elegir (un paso cada uno).
  const parts = product && isCombo ? comboParts(product) : []
  const steps = parts.filter(part => !part.fixed)

  const picked = (ruleId: string) => choices[ruleId] ?? []
  /** Máximo vigente: puede bajar según otra elección, por ejemplo el tamaño de palomitas. */
  const limit = (rule: ModifierRule) => product ? maxFor(product, rule, choices) : rule.max
  /** Con varias opciones permitidas, al llegar al máximo las demás se bloquean. */
  const full = (rule: ModifierRule) => rule.max > 1 && picked(rule.id).length >= limit(rule)
  const blocked = (rule: ModifierRule, option: ModifierOption) => !option.available || (full(rule) && !picked(rule.id).includes(option.id))
  const incomplete = (part: ComboPart) => part.rules.some(rule => ruleApplies(rule, choices) && ruleProblem(rule, picked(rule.id), limit(rule)))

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

  /** Desde la lista: con todo completo se agrega; si falta algo, se abre el primer producto incompleto. */
  function addCombo() {
    const missing = parts.findIndex(part => !part.fixed && incomplete(part))
    if (ready || missing < 0) {
      add()
      return
    }
    setView({ kind: 'part', index: missing, snapshot: choices })
    setTouched(true)
  }

  function startSteps() {
    setTouched(false)
    setView({ kind: 'steps', step: 0, snapshot: choices })
  }

  /** Siguiente paso (o agregar, en el último) solo con el producto actual completo. */
  function nextStep() {
    if (view.kind !== 'steps') return
    const part = steps[view.step]
    if (part && incomplete(part)) {
      setTouched(true)
      return
    }
    setTouched(false)
    if (view.step >= steps.length - 1) add()
    else setView({ kind: 'steps', step: view.step + 1, snapshot: choices })
  }

  /** Atrás deshace lo que se cambió en el paso actual y regresa al anterior (o a la lista), que conserva lo elegido. */
  function previousStep() {
    if (view.kind !== 'steps') return
    setChoices(view.snapshot)
    setTouched(false)
    setView(view.step === 0 ? { kind: 'summary' } : { kind: 'steps', step: view.step - 1, snapshot: view.snapshot })
  }

  function openPart(index: number) {
    setTouched(false)
    setView({ kind: 'part', index, snapshot: choices })
  }

  /** Cancelar deshace lo que se cambió en ese producto. */
  function cancelPart() {
    if (view.kind !== 'part') return
    setChoices(view.snapshot)
    setTouched(false)
    setView({ kind: 'summary' })
  }

  function savePart() {
    if (view.kind !== 'part') return
    const part = parts[view.index]
    if (part && incomplete(part)) {
      setTouched(true)
      return
    }
    setTouched(false)
    setView({ kind: 'summary' })
  }

  function renderRule(rule: ModifierRule, legend = rule.title) {
    if (!product || !ruleApplies(rule, choices)) return null
    const fixed = rule.fixedSelection ? rule.options[0] : undefined
    if (fixed) {
      return (
        <fieldset key={rule.id} className={styles.rule}>
          <legend>{legend}<small>Incluido</small></legend>
          <label className={cx(styles.option, styles.checked, styles.fixedOption)}>
            {fixed.imageUrl && <OptionIcon src={fixed.imageUrl} name={fixed.name} />}
            <span>{fixed.name}{fixed.capacityLabel && <small>{` ${fixed.capacityLabel}`}</small>}</span>
            <input type="radio" name={rule.id} checked disabled />
          </label>
        </fieldset>
      )
    }
    const index = product.rules.indexOf(rule)
    // En estos maxicombos el dulce incluido se personaliza en un solo selector.
    // La opción fija sigue en la selección enviada al carrito.
    if (presentationOnly && rule.kind === 'size' && rule.title.startsWith('Dulce:') &&
      rule.options.length === 1 && rule.options[0]?.available && rule.options[0].extraCents === 0 &&
      picked(rule.id).includes(rule.options[0].id) &&
      product.rules.some(other => other.kind === 'flavor' && other.title.startsWith('Dulce:'))) return null
    const preferred = defaults[rule.id] ?? []
    const options = [...rule.options].sort((a, b) => Number(b.available) - Number(a.available) ||
      Number(preferred.includes(b.id)) - Number(preferred.includes(a.id)))
    const cards = options.some(option => option.imageUrl) || (isCombo && rule.kind === 'flavor')
    if (!isCombo && !options.length && rule.min === 0) return null
    const showPrices = index === 0 && (rule.kind === 'size' || (!isCombo && rule.kind !== 'extra')) &&
      options.some(option => option.available && option.extraCents !== 0)
    const problem = touched ? ruleProblem(rule, choices[rule.id] ?? [], limit(rule)) : ''
    return (
      <fieldset key={rule.id} className={styles.rule}>
        <legend>
          {legend}
          <small>{rule.min > 0 ? 'Obligatorio' : 'Opcional'}{rule.max > 1 ? ` · hasta ${limit(rule)}` : ''}</small>
        </legend>
        {rule.max === 1 && rule.min === 0 && <p className={styles.hint}>Puedes dejarlo sin elegir: toca otra vez la opción para quitarla.</p>}
        {(rule.allowSplit || rule.portionSplit) && limit(rule) > 1 &&
          <p className={styles.hint}>Si eliges dos sabores, se sirve mitad y mitad.</p>}
        {/* Con íconos, cada opción es una tarjeta vertical (ícono arriba), como las tarjetas de películas. */}
        <div className={cx(styles.options, cards && styles.cards)}>
          {options.map(option => {
            const sizePrices = option.extraCentsByOption && product.rules
              .filter(item => item.kind === 'size')
              .flatMap(item => item.options)
              .filter(size => size.available && option.extraCentsByOption?.[size.id] !== undefined)
              .map(size => ({ name: size.name, amount: option.extraCentsByOption![size.id]! }))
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
                {option.available && (sizePrices?.length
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
  }

  /** Reglas de un producto del combo, con la acción como título (el producto ya está en el encabezado). */
  const partRules = (part: ComboPart) => part.rules.map(rule => renderRule(rule, product ? splitRuleTitle(rule.title, product.name).action : rule.title))

  const quantityField = (
    <div className={styles.quantity}>
      <span aria-hidden="true">{quantityLabel}</span>
      <QuantityStepper value={quantity} onChange={setQuantity} label={quantityLabel} min={1} max={10} />
    </div>
  )
  const sameNote = (
    <p className={styles.same}>
      {quantity > 1 ? `Los ${quantity} ${noun}s llevarán la misma personalización.` : `Si pides varios ${noun}s, todos llevarán la misma personalización.`}
      {' '}Si quieres sabores u opciones distintas, agrega otro {noun} por separado.
    </p>
  )

  const stepPart = view.kind === 'steps' ? steps[view.step] : undefined
  const editedPart = view.kind === 'part' ? parts[view.index] : undefined
  const last = view.kind === 'steps' && view.step >= steps.length - 1

  const footer = !isCombo
    ? (
      <div className={styles.footer}>
        {sameNote}
        {quantityField}
        <button type="button" className={`btn btn-primary ${styles.add}`} disabled={!product?.available} onClick={add}>{addLabel}</button>
      </div>
    )
    : view.kind === 'steps'
      ? (
        <div className={styles.footer}>
          <p className={styles.same}>Total del combo: <strong>{formatMoney(unit * quantity)}</strong></p>
          <button type="button" className="btn btn-secondary" onClick={previousStep}><ChevronLeft size={18} aria-hidden="true" /> Atrás</button>
          <button type="button" className={`btn btn-primary ${styles.add}`} disabled={!product?.available} onClick={nextStep}>
            {last ? addLabel : <>Siguiente <ChevronRight size={18} aria-hidden="true" /></>}
          </button>
        </div>
      )
      : view.kind === 'part'
        ? (
          <div className={styles.footer}>
            <p className={styles.same}>Total del combo: <strong>{formatMoney(unit * quantity)}</strong></p>
            <button type="button" className="btn btn-secondary" onClick={cancelPart}>Cancelar</button>
            <button type="button" className={`btn btn-primary ${styles.add}`} onClick={savePart}>Guardar</button>
          </div>
        )
        : (
          <div className={styles.footer}>
            {sameNote}
            {quantityField}
            <div className={styles.comboActions}>
              {steps.length > 0 && <button type="button" className="btn btn-secondary" onClick={startSteps}>Personalizar paso a paso</button>}
              <button type="button" className={`btn btn-primary ${styles.add}`} disabled={!product?.available} onClick={addCombo}>{addLabel}</button>
            </div>
          </div>
        )

  return (
    <BaseDialog open={!!product} label={product ? `${editing ? 'Editar' : 'Personalizar'} ${product.name}` : 'Personalizar'} onClose={onClose}
      hideClose footer={footer}>
      {product && (stepPart || editedPart
        ? (
          <>
            <div className={styles.stepHead}>
              <div>
                <p className={styles.stepCount}>
                  {stepPart ? `${product.name} · Paso ${view.kind === 'steps' ? view.step + 1 : 1} de ${steps.length}` : `${product.name} · Editar un producto`}
                </p>
                <h2 className={styles.stepName}>{(stepPart ?? editedPart)!.name}</h2>
              </div>
              <button type="button" className={styles.closeInline} aria-label="Cerrar" onClick={onClose}><X size={20} /></button>
            </div>
            {stepPart && view.kind === 'steps' && (
              <div className={styles.progress} role="progressbar" aria-label="Avance de la personalización"
                aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={view.step + 1}>
                <span style={{ width: `${((view.step + 1) / steps.length) * 100}%` }} />
              </div>
            )}
            {partRules((stepPart ?? editedPart)!)}
          </>
        )
        : (
          <>
            <div className={styles.top}>
              <ProductPicture product={product} />
              <button type="button" className={styles.close} aria-label="Cerrar" onClick={onClose}><X size={20} /></button>
            </div>
            <h2 className={styles.name}>{editing ? `Editar ${product.name}` : product.name}</h2>
            <p className={styles.description}>{product.description}</p>
            {isCombo
              ? (
                <>
                  <h3 className={styles.partsTitle}>Tu combo incluye</h3>
                  <ul className={styles.parts} role="list">
                    {parts.map((part, index) => {
                      const missing = touched && !part.fixed && incomplete(part)
                      return (
                        <li key={part.key} className={cx(styles.part, missing && styles.partMissing)}>
                          <div className={styles.partText}>
                            <strong>{part.name}</strong>
                            <span>{describePart(part, choices) || 'Sin elegir'}</span>
                            {missing && <small className="field-error">Falta elegir</small>}
                          </div>
                          {part.fixed
                            ? <span className={styles.included}>Incluido</span>
                            : (
                              <button type="button" className="btn btn-secondary btn-small" aria-label={`Editar ${part.name}`} onClick={() => openPart(index)}>
                                <Pencil size={15} aria-hidden="true" /> Editar
                              </button>
                            )}
                        </li>
                      )
                    })}
                  </ul>
                </>
              )
              : product.rules.map(rule => renderRule(rule))}
          </>
        ))}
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
