import Board from './Board'
import Phone from './Phone'

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '')
  return path === '/board' ? <Board /> : <Phone />
}
