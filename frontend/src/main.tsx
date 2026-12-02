import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { loadConfig } from './app/config'
import { ConfigContext, ServicesContext } from './app/services'
import { createCinepolisAdapters } from './adapters/cinepolis/adapters'
import { connectTo } from './adapters/cinepolis/hub'
import { appStore } from './app/stores/app'
import App from './App'
import './styles/tokens.css'

const root=createRoot(document.getElementById('app')!)
async function start(){
  root.render(<p role="status">Cargando cines…</p>)
  try {
    const config=await loadConfig()
    const services=createCinepolisAdapters({mode:'cinepolis',baseUrl:config.apiBaseUrl,connect:connectTo(config.hubUrl)})
    const {complexes,limits}=await services.catalog.bootstrap()
    appStore.getState().setComplexes(complexes,limits)
    if(!appStore.getState().primaryComplex && complexes[0]) appStore.getState().selectComplexes([complexes[0].id])
    root.render(<ConfigContext value={config}><ServicesContext value={services}>
      <QueryClientProvider client={new QueryClient()}><BrowserRouter><App/></BrowserRouter></QueryClientProvider>
    </ServicesContext></ConfigContext>)
  } catch {
    root.render(<p role="alert">No se pudieron cargar los cines. <button onClick={()=>void start()}>Reintentar</button></p>)
  }
}
void start()
