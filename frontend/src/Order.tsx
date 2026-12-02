import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useServices } from './app/services'
import { useProducts } from './app/queries'
import { lineKey, replaceLine, type CartLine } from './app/stores/cart'
import type { Complex, Hold, Product } from './domain/models'
import Seats from './Seats'
import ProductCustomizer from './features/food/ProductCustomizer'
import { formatMoney } from './shared/lib/money'
import { errorMessage } from './shared/lib/messages'
import { toApiError } from './shared/lib/errors'
import StateView from './shared/ui/StateView'
import QrCode from './shared/ui/QrCode'

export function Receipt() {
  const { checkout } = useServices()
  const { id = '' } = useParams()
  const query = useQuery({queryKey:['purchase',id],queryFn:()=>checkout.getPurchase(id)})
  const p = query.data
  return <section className="page-wrap subview-pad"><StateView loading={query.isPending} error={query.error} onRetry={()=>void query.refetch()}>
    {p && <article className="summary-card"><h1>Comprobante de compra</h1><p>Folio · {p.id}</p>
      <p>{p.screening?.movieTitle} {p.tickets.map(t=>t.seatLabel).join(', ')}</p>
      {p.items.map((i,n)=><p key={n}>{i.quantity} × {i.name} · {i.detail}</p>)}
      <strong>Total · {formatMoney(p.totals.totalCents)}</strong>
      {p.admissionToken && <div style={{maxWidth:200}}><QrCode value={p.admissionToken} label="Código de acceso"/></div>}
    </article>}</StateView><Link to="/">Volver a cartelera</Link></section>
}

export function Order({ cine, max }: { cine: Complex; max: number }) {
  const { id } = useParams()
  const { checkout, catalog } = useServices()
  const navigate = useNavigate()
  const screening = useQuery({queryKey:['screening',id],enabled:!!id,queryFn:()=>catalog.getScreening(id!)})
  const complexId = screening.data?.complexId ?? cine.id
  const [step, setStep] = useState<'seats'|'food'|'payment'>(id ? 'seats' : 'food')
  const [hold, setHold] = useState<Hold|null>(null)
  const [types,setTypes]=useState<Record<string,string>>({})
  const owned = useRef<Hold|null>(null)
  const [lines, setLines] = useState<CartLine[]>([])
  const [custom, setCustom] = useState<{product:Product; line?:CartLine}|null>(null)
  const [category, setCategory] = useState('')
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')
  const products = useProducts(step === 'food' ? complexId : null)
  const key = useRef(crypto.randomUUID())
  const quote = useQuery({queryKey:['quote',complexId,hold?.id,hold?.seatIds,types,lines],enabled:step !== 'seats' && (!!hold || !!lines.length),
    queryFn:()=>checkout.createQuote({complexId,holdId:hold?.id ?? null,tickets:hold?.seatIds.map(seatId=>({seatId,ticketTypeId:types[seatId] ?? 'tt-general'})) ?? [],
      items:lines,promotionId:null,ticketCodeGrant:null,pickup:lines.length ? 'before' : null})})
  useEffect(()=>()=>{if (owned.current) void checkout.releaseHold(owned.current.id)},[checkout])
  useEffect(()=>{
    if (!hold || paying) return
    const timer = setTimeout(()=>{
      void checkout.releaseHold(hold.id)
      owned.current=null
      setHold(null)
      setStep('seats')
      setError('El apartado venció. Elige tus asientos de nuevo.')
    }, Math.max(0,hold.expiresAt.getTime()-Date.now()))
    return ()=>clearTimeout(timer)
  },[hold,paying,checkout])
  async function pay(form: HTMLFormElement) {
    if (paying || !quote.data) return
    const data = new FormData(form)
    setPaying(true)
    setError('')
    try {
      const fresh = await quote.refetch({throwOnError:true})
      if (!fresh.data || fresh.data.totalCents !== quote.data.totalCents) throw new Error('El total cambió. Revisa el pedido.')
      const result=await checkout.createPurchase({quoteId:fresh.data.id,customer:{firstName:String(data.get('nombre')).trim(),lastName:'',email:String(data.get('correo')).trim()},paymentMethod:'card'},key.current)
      owned.current=null
      navigate('/compras/'+encodeURIComponent(result.id),{replace:true})
    } catch(e) {setError(errorMessage(toApiError(e)))}
    finally {setPaying(false)}
  }
  const items = products.data ?? []
  const categories = [...new Map(items.map(p=>[p.category.code,p.category.name])).entries()]
  const selected = custom?.line
  return <section className="page-wrap subview-pad">
    <Link className="back-link" to="/">← Cartelera</Link><h1 className="rail-heading">{step==='seats'?'Elige tus asientos':step==='food'?'Dulcería':'Finalizar compra'}</h1>
    {error && <p role="alert">{error}</p>}
    {step==='seats' ? <StateView loading={screening.isPending} error={screening.error}>
      {screening.data && <Seats screening={screening.data} max={max} hold={hold} initialTypes={types} onHold={(h,t)=>{setTypes(t);owned.current=h;setHold(h);setError('');setStep('food')}}/>}
    </StateView> : <div className="booking-grid"><div>
      {step==='food' ? <StateView loading={products.isPending} error={products.error} empty={!items.length} emptyTitle="Sin productos disponibles" onRetry={()=>void products.refetch()}>
        <label>Categoría <select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas</option>{categories.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
        <div className="dulceria-grid">{items.filter(p=>!category || p.category.code===category).map(product=><article className="snack-card" key={product.id}>
          {product.imageUrl && <img src={product.imageUrl} alt="" loading="lazy"/>}<h3>{product.name}</h3><p>{product.description}</p>
          <div className="snack-footer"><strong>{formatMoney(product.basePriceCents)}</strong><button className="btn-primary" disabled={!product.available} onClick={()=>setCustom({product})}>Agregar</button></div>
        </article>)}</div>
      </StateView> : <form className="clean-form checkout-box" onSubmit={e=>{e.preventDefault();void pay(e.currentTarget)}}>
        <label className="field">Nombre completo<input name="nombre" required maxLength={100} autoComplete="name"/></label>
        <label className="field">Correo electrónico<input name="correo" type="email" required maxLength={150} autoComplete="email"/></label>
        <button className="btn-primary" disabled={paying || !quote.data || quote.isFetching}>{paying?'Confirmando…':'Confirmar pago de prueba'}</button>
      </form>}
      </div><aside className="summary-card"><h2>Tu pedido</h2><p>{screening.data?.room.label ?? cine.name} · {screening.data?.businessDate ?? new Date().toLocaleDateString('es-MX')}</p>
        <div className="order-lines">{quote.data?.lines.filter(l=>l.kind==='ticket').map((l,i)=><p key={i}>{l.detail} · {formatMoney(l.totalCents)}</p>)}
        {lines.map(l=><div key={l.key}><strong>{l.quantity} × {l.name}</strong><p>{l.detail}</p>
          {step==='food' && <><button onClick={()=>{const product=items.find(p=>p.id===l.productId);if(product)setCustom({product,line:l})}}>Editar</button> <button onClick={()=>setLines(lines.filter(v=>v.key!==l.key))}>Quitar</button></>}</div>)}</div>
        {quote.error && <p role="alert">{errorMessage(toApiError(quote.error))} <button onClick={()=>void quote.refetch()}>Reintentar</button></p>}
        {quote.data && <p className="summary-total">Total · {formatMoney(quote.data.totalCents)}</p>}
        {step==='food' && <button className="btn-primary" disabled={!quote.data || !!quote.error || (!hold && !lines.length)} onClick={()=>setStep('payment')}>Ir a pago</button>}
        {step==='food' && hold && <button className="back-link" onClick={()=>setStep('seats')}>Editar asientos</button>}
        {step==='payment' && <button disabled={paying} className="back-link" onClick={()=>setStep('food')}>Volver a dulcería</button>}</aside></div>}
    {custom && <ProductCustomizer product={custom.product} initial={selected ? {choices:Object.fromEntries(selected.choices.map(c=>[c.ruleId,c.optionIds])),quantity:selected.quantity}:null}
      onClose={()=>setCustom(null)} onAdd={line=>{setLines(current=>{
        if(selected) return replaceLine(current,selected.key,line)
        const k=lineKey(line)
        return current.some(l=>l.key===k) ? current.map(l=>l.key===k?{...l,quantity:Math.min(999,l.quantity+line.quantity)}:l) : [...current,{...line,key:k}]
      });setCustom(null)}}/>}
  </section>
}
