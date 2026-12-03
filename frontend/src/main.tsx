import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { queryClient } from './lib/queryClient'

// Em produção o app mora em admin.calory.com.br/hub/ e o servidor não devolve o index.html para
// qualquer endereço; com HashRouter (/hub/#/clientes) não precisa mexer no nginx.
const Roteador = import.meta.env.VITE_ROTEADOR === 'hash' ? HashRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Roteador>
        <App />
      </Roteador>
    </QueryClientProvider>
  </StrictMode>,
)
