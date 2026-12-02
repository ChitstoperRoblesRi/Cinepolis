import { useState,useEffect } from 'react'
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router'
import { MapPin, Search, ShoppingBag } from 'lucide-react'
import { useAppStore, appStore } from './app/stores/app'
import Home from './Home'
import Detail from './Detail'
import { Order, Receipt } from './Order'
import type { Complex } from './domain/models'

function OrderRoute({cine,max}:{cine:Complex;max:number}) {
  const {id}=useParams()
  return <Order key={id ?? cine.id} cine={cine} max={max}/>
}
export default function App() {
  const complexes=useAppStore(s=>s.complexes)
  const cine=useAppStore(s=>s.primaryComplex)
  const max=useAppStore(s=>s.limits.maxSeatsPerPurchase)
  const [search,setSearch]=useState(false)
  const [term,setTerm]=useState('')
  const [scrolled,setScrolled]=useState(false)
  const location=useLocation()
  const navigate=useNavigate()
  const tab=new URLSearchParams(location.search).get('tab') ?? 'cartelera'
  useEffect(()=>{window.scrollTo(0,0)},[location.pathname])
  useEffect(()=>{
    function scroll(){setScrolled(window.scrollY>420)}
    window.addEventListener('scroll',scroll,{passive:true})
    return ()=>window.removeEventListener('scroll',scroll)
  },[])
  if (!cine) return <p>No hay complejos disponibles.</p>
  return <><header className={'navbar '+(location.pathname==='/' && !scrolled?'navbar-over-hero':'')}><div className="navbar-inner">
    <div className="nav-left"><Link className="brand-link" to="/" aria-label="Cinépolis Inicio"><img className="brand-svg" src="/marca.svg" alt="Cinépolis"/></Link>
    <nav className="nav-links">{['Cartelera','Dulcería','Preventas','IMAX','VIP'].map((label,i)=>{
      const key=['cartelera','dulceria','preventas','imax','vip'][i]!
      return <Link key={key} className={'nav-link '+((location.pathname==='/' && key===tab)||location.pathname==='/'+key?'active':'')} to={key==='dulceria'?'/dulceria':'/?tab='+key}>{label}</Link>
    })}</nav></div><div className="nav-right"><div className={'search-wrap '+(search?'open':'')}><button className="icon-btn" aria-label="Buscar" onClick={()=>setSearch(!search)}><Search/></button>
      <input aria-label="Buscar película" className="search-input" value={term} onChange={e=>{setTerm(e.target.value);navigate('/')}}/></div>
      <label className="cinema-picker"><MapPin size={15}/><select aria-label="Seleccionar complejo" value={cine.id} onChange={e=>{appStore.getState().selectComplexes([e.target.value]);navigate('/')}}>
        {complexes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <Link to="/dulceria" className="profile-btn" aria-label="Dulcería"><ShoppingBag/></Link></div></div></header>
    <main className="main-root"><Routes><Route path="/" element={<Home term={term} tab={tab}/>}/>
      <Route path="/cartelera" element={<Home term={term} tab={tab}/>}/>
      <Route path="/peliculas/:slug" element={<Detail cine={cine}/>}/>
      <Route path="/compra/:id" element={<OrderRoute cine={cine} max={max}/>}/>
      <Route path="/dulceria" element={<OrderRoute cine={cine} max={max}/>}/>
      <Route path="/compras/:id" element={<Receipt/>}/>
      <Route path="*" element={<section className="page-wrap subview-pad"><Link to="/">Volver a cartelera</Link></section>}/>
    </Routes></main></>
}
