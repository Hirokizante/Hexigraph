import { useState, type SubmitEvent } from 'react'
import {
  ArrowRight, Bandage, Feather, FlaskConical, HeartPulse, Minus, Pencil,
  Plus, Shield, Sword, Undo2, X,
} from 'lucide-react'
import { combatSchema, damage, type Combatant, type Status } from './combat'
import type { Target } from './tokens'

type Save = (state: Combatant) => void
interface Props {
  target: Target
  save: Save
  undo?: () => void
  busy: boolean
  demo: boolean
}

export function Inspector({ target, save, undo, busy, demo }: Props) {
  const state = target.record?.state
  const [editing, setEditing] = useState(!state)
  return <article aria-busy={busy}>
    <div className="row">
      <h1>{target.name}{state?.number && <b> {state.number}</b>}</h1>
      {undo && target.editable && !editing && <button disabled={busy} onClick={undo}><Undo2 /> Undo</button>}
      {state && target.editable && !editing && <button disabled={busy} onClick={() => setEditing(true)}><Pencil /> Edit</button>}
    </div>
    {!target.editable && <p>Read only. Ask the GM for character update access.</p>}
    {!state && !target.editable && <p>This token has no Hexigraph data.</p>}
    <fieldset disabled={busy || !target.editable}>
      {editing && target.editable ? <Setup state={state} save={save} cancel={() => setEditing(false)} /> :
        state && <>
          <div className="row health">
            <HeartPulse /> Hit points
            <strong>{state.hp} <small>/ {state.maxHp}</small></strong>
          </div>
          <div className="track"><div style={{ width: (100 * state.hp / state.maxHp) + '%' }} /></div>
          <dl>
            <div><dt>Temp HP</dt><dd>{state.tempHp}</dd></div>
            <div><dt><Shield />Armor</dt><dd>{state.armor}</dd></div>
            <div><dt><Feather />Evasion</dt><dd>{state.evasion}</dd></div>
            <div><dt>Wounds</dt><dd>{state.wounds} / {state.slots}</dd></div>
          </dl>
          {target.editable && <Resolution state={state} save={save} demo={demo} />}
          <Statuses state={state} save={save} editable={target.editable} />
        </>}
    </fieldset>
  </article>
}

const fields = [
  ['hp', 'Current HP'], ['maxHp', 'Max HP'], ['tempHp', 'Temp HP'], ['number', 'NPC # (optional)'],
  ['armor', 'Armor'], ['evasion', 'Evasion'], ['wounds', 'Mortal Wounds'], ['slots', 'Wound slots'],
] as const

function Setup({ state, save, cancel }: { state?: Combatant, save: Save, cancel: () => void }) {
  const [error, setError] = useState('')
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const values = Object.fromEntries(fields.map(([field]) =>
      [field, data.get(field) === '' ? null : Number(data.get(field))]))
    const result = combatSchema.safeParse({ ...values, statuses: state?.statuses ?? [] })
    if (result.success) save(result.data)
    else setError('Check that HP and wounds fit within their limits.')
  }

  return <form onSubmit={submit}>
    <p>{state ? 'Set values directly without resolving damage.' : 'Set starting values for this token.'}</p>
    <div className="grid">
      {fields.map(([field, label]) => <label key={field}>{label}
        <input type="number" name={field} required={field !== 'number'} max={9999}
          min={field === 'maxHp' || field === 'number' ? 1 : 0}
          defaultValue={state?.[field] ?? (['hp', 'maxHp', 'number'].includes(field) ? '' : 0)} />
      </label>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="row">
      {state && <button type="button" onClick={cancel}>Cancel</button>}
      <button className="primary">{state ? 'Save values' : 'Start tracking'}</button>
    </div>
  </form>
}

function Resolution({ state, save, demo }: { state: Combatant, save: Save, demo: boolean }) {
  const [heal, setHeal] = useState(false)
  const [value, setValue] = useState(demo && state.hp === 7 ? '12' : '')
  const amount = Number(value)
  const valid = Number.isInteger(amount) && amount > 0 && amount <= 99999
  const preview = !valid ? null : heal
    ? { ...state, hp: Math.min(state.maxHp, state.hp + amount) }
    : damage(state, amount)
  const changed = preview && (preview.hp !== state.hp || preview.tempHp !== state.tempHp ||
    preview.wounds !== state.wounds)

  return <form className="resolution" onSubmit={e => {
    e.preventDefault()
    if (preview && changed) save(preview)
  }}>
    <div className="row modes">
      <button type="button" aria-pressed={!heal} onClick={() => setHeal(false)}><Sword /> Damage</button>
      <button type="button" aria-pressed={heal} onClick={() => setHeal(true)}><Bandage /> Heal</button>
    </div>
    <label htmlFor="amount">{heal ? 'Healing' : 'Final damage after Armor and Resistance'}</label>
    <div className="row">
      <input id="amount" required type="number" min={1} max={99999} value={value}
        placeholder="0" onChange={event => setValue(event.target.value)} />
      <button className="primary" disabled={!changed}>Apply {heal ? 'healing' : 'damage'}</button>
    </div>
    <output aria-live="polite">
      {preview ? <><ArrowRight /> {preview.hp}/{preview.maxHp} HP
        {state.tempHp > 0 && ' · ' + preview.tempHp + ' temp'}
        {' · '}{preview.wounds}/{preview.slots} wounds
        {preview.hp === 0 && ' · Downed'}
      </> : 'Enter an amount to preview the result.'}
    </output>
  </form>
}

function Statuses({ state, save, editable }: { state: Combatant, save: Save, editable: boolean }) {
  const [editing, setEditing] = useState<number>()
  const current = editing === undefined ? undefined : state.statuses[editing]
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const status: Status = {
      name: String(data.get('name')).trim(),
      stacks: Number(data.get('stacks')),
      rounds: data.get('rounds') === '' ? null : Number(data.get('rounds')),
    }
    const statuses = [...state.statuses]
    if (editing !== undefined) statuses[editing] = status
    save({ ...state, statuses })
  }

  return <section>
    <div className="row">
      <h2>Statuses</h2>
      {editable && editing === undefined && state.statuses.length < 24 &&
        <button className="subtle" onClick={() => setEditing(state.statuses.length)}><Plus /> Add status</button>}
    </div>
    {editing !== undefined ? <form onSubmit={submit} className="status-form">
      <label>Status name<input name="name" required maxLength={48} pattern=".*\S.*" defaultValue={current?.name} /></label>
      <div className="grid">
        <label>Stacks<input type="number" name="stacks" required min={1} max={9999} defaultValue={current?.stacks ?? 1} /></label>
        <label>Rounds<input type="number" name="rounds" min={0} max={9999} placeholder="Untimed" defaultValue={current?.rounds ?? ''} /></label>
      </div>
      <div className="row">
        {current && <button type="button" onClick={() => save({ ...state, statuses: state.statuses.filter((_, i) => i !== editing) })}>
          <Minus /> Clear</button>}
        <button type="button" onClick={() => setEditing(undefined)}><X /> Cancel</button>
        <button className="primary">Save</button>
      </div>
    </form> : <>
      {!state.statuses.length && <p>No active statuses.</p>}
      {state.statuses.map((status, i) => <button key={i} className="effect" onClick={() => setEditing(i)}>
        <FlaskConical /><strong>{status.name} ×{status.stacks}</strong>
        <span>{status.rounds === null ? 'Untimed' : status.rounds + (status.rounds === 1 ? ' round' : ' rounds')}</span>
        {editable && <Pencil />}
      </button>)}
    </>}
  </section>
}
