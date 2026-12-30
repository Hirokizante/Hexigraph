import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import OBR from '@owlbear-rodeo/sdk'
import { RotateCcw } from 'lucide-react'
import { bandit, type Combatant } from './combat'
import { prepare, type Target } from './tokens'
import type { Review } from './placement'
import { watchSelection } from './owlbear'
import { Inspector } from './Inspector'
import './style.css'

const demo = !OBR.isAvailable
function sample(): Target {
  const target = { id: 'demo', name: 'Bandit', record: null, editable: true }
  return { ...target, record: prepare(target, bandit) }
}

function App() {
  const [selection, setView] = useState<Target[] | string>(() => demo ? [sample()] : 'Connecting to Owlbear Rodeo…')
  const view = typeof selection === 'string' ? undefined : selection[0]!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [undo, setUndo] = useState<{ id: string, operation: string, previous: Combatant }>()
  const watcher = useRef<ReturnType<typeof watchSelection> | null>(null)
  useEffect(() => {
    if (demo) return
    watcher.current = watchSelection(setView, () => setUndo(undefined))
    return watcher.current.dispose
  }, [])

  async function apply(review: Review) {
    if (busy || !watcher.current) return
    setBusy(true)
    setError('')
    try {
      const results = await watcher.current.apply(review)
      const target = review.rows[0]!.target
      const operation = results[0]?.operation
      if (results.length === 1 && !operation) setError(results[0]!.message)
      setUndo(results.length === 1 && operation && target.record
        ? { id: target.id, operation, previous: target.record.state } : undefined)
      return results
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Placement failed. Check room permissions.')
    } finally {
      await watcher.current.refresh()
      setBusy(false)
    }
  }

  async function save(state: Combatant, isUndo = false) {
    if (busy || !view || !view.editable) return
    setBusy(true)
    setError('')
    try {
      const next = prepare(view, state)
      if (demo) setView([{ ...view, record: next }])
      else if (watcher.current) await watcher.current.save(view, next)
      else throw new Error('Waiting for Owlbear Rodeo.')
      setUndo(view.record && !isUndo
        ? { id: view.id, operation: next.operation, previous: view.record.state }
        : undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Edit failed. Check room permissions.')
    } finally {
      await watcher.current?.refresh()
      setBusy(false)
    }
  }

  return <main>
    <header>
      <img src={import.meta.env.BASE_URL + 'hexigraph.svg'} width="22" height="25" alt="" /> Hexigraph
      {demo && <><span>Demo</span><button className="subtle" onClick={() => {
        setView([sample()]); setError(''); setUndo(undefined)
      }}><RotateCcw /> Reset</button></>}
    </header>
    {error && <p role="alert">{error} <button onClick={() => setError('')}>Dismiss</button></p>}
    {typeof selection === 'string' || !view ? <p className="empty" role="status">{selection as string}</p> :
      <Inspector key={JSON.stringify(selection.length > 1 ? selection.map(t => t.id) : [view.id, view.record?.operation, view.editable])}
        targets={selection} apply={apply} busy={busy} save={save} demo={demo}
        undo={undo?.id === view.id && undo.operation === view.record?.operation
          ? () => save(undo.previous, true) : undefined} />}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
