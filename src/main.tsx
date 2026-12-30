import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import OBR from '@owlbear-rodeo/sdk'
import { RotateCcw } from 'lucide-react'
import { bandit, type Combatant } from './combat'
import { prepare, type Target } from './tokens'
import type { PlacementOutcome, Review } from './placement'
import { watchSelection } from './owlbear'
import { Inspector } from './Inspector'
import './style.css'

const demo = !OBR.isAvailable
function sample(): Target {
  const target = { id: 'demo', name: 'Bandit', record: null, editable: true }
  return { ...target, record: prepare(target, bandit) }
}

function App() {
  const [selection, setSelection] = useState<Target[] | string>(() => demo ? [sample()] : 'Connecting to Owlbear Rodeo…')
  const view = typeof selection === 'string' ? undefined : selection[0]
  const [results, setResults] = useState<PlacementOutcome[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [undo, setUndo] = useState<{ id: string, operation: string, previous: Combatant }>()
  const watcher = useRef<ReturnType<typeof watchSelection> | null>(null)
  useEffect(() => {
    if (demo) return
    watcher.current = watchSelection(value => {
      if (typeof value === 'string') setResults(undefined)
      setSelection(value)
    }, () => setUndo(undefined))
    return watcher.current.dispose
  }, [])

  async function commit(change: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await change()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Edit failed. Check room permissions.')
    } finally {
      await watcher.current?.refresh()
      setBusy(false)
    }
  }

  function apply(review: Review) {
    return commit(async () => {
      if (!watcher.current) throw new Error('Waiting for Owlbear Rodeo.')
      const outcomes = await watcher.current.apply(review)
      const target = review.rows[0]!.target
      const operation = outcomes[0]?.operation
      if (outcomes.length === 1 && !operation) setError(outcomes[0]!.message)
      setUndo(outcomes.length === 1 && operation && target.record
        ? { id: target.id, operation, previous: target.record.state } : undefined)
      setResults(outcomes)
    })
  }

  function save(state: Combatant, isUndo = false) {
    if (!view?.editable) return
    return commit(async () => {
      const next = prepare(view, state)
      if (demo) setSelection([{ ...view, record: next }])
      else if (watcher.current) await watcher.current.save(view, next)
      else throw new Error('Waiting for Owlbear Rodeo.')
      setUndo(view.record && !isUndo
        ? { id: view.id, operation: next.operation, previous: view.record.state }
        : undefined)
    })
  }

  return <main>
    <header>
      <img src={import.meta.env.BASE_URL + 'hexigraph.svg'} width="22" height="25" alt="" /> Hexigraph
      {demo && <><span>Demo</span><button className="subtle" onClick={() => {
        setSelection([sample()]); setError(''); setUndo(undefined)
      }}><RotateCcw /> Reset</button></>}
    </header>
    {error && <p role="alert">{error} <button onClick={() => setError('')}>Dismiss</button></p>}
    {typeof selection === 'string' ? <p className="empty" role="status">{selection}</p> : view &&
      <Inspector key={JSON.stringify(selection.length > 1 ? selection : [view.id, view.record?.operation, view.editable])}
        targets={selection} results={results} apply={apply} busy={busy} save={save} demo={demo}
        undo={undo?.id === view.id && undo.operation === view.record?.operation
          ? () => save(undo.previous, true) : undefined} />}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
