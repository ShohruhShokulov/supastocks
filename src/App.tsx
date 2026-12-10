import Admin from './Admin'
import Board from './Board'
import Phone from './Phone'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  if (path === '/admin') return <Admin />
  if (path === '/board') return <Board />
  if (path === '/trade') return <Phone />
  const wide = window.matchMedia('(min-width: 1024px)').matches
  return wide ? <Board /> : <Phone />
}
