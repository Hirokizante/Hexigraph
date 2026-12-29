import { useState, type SubmitEvent } from 'react'
import {
  ArrowRight, Bandage, Feather, FlaskConical, HeartPulse, Minus, Pencil,
  Plus, Shield, Sword, Undo2, X,
} from 'lucide-react'
import {
  combatantKinds, combatSchema, damage, kindRules, pendingWounds, previewRawDamage, rollArmor, standing,
  type Combatant, type Status,
} from './combat'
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
    {!target.editable && <p>Read only. {target.readOnlyReason}</p>}
    {!state && !target.editable && <p>This token has no Hexigraph data.</p>}
    <fieldset disabled={busy || !target.editable}>
      {editing && target.editable ? <Setup state={state} save={save} cancel={() => setEditing(false)} /> :
        state && <>
          <div className="standing">{state.kind ?? 'Type unset'} · {standing(state)}</div>
          <div className="row health">
            <HeartPulse /> Hit points
            <strong>{state.hp} <small>/ {state.maxHp}</small></strong>
          </div>
          <div className="track"><div style={{ width: (100 * state.hp / state.maxHp) + '%' }} /></div>
          <dl>
            <div><dt>Temp HP</dt><dd>{state.tempHp}</dd></div>
            <div><dt><Shield />Armor</dt><dd>{state.armor}</dd></div>
            <div><dt><Feather />Evasion</dt><dd>{state.evasion}</dd></div>
            <div><dt>Wounds</dt><dd>{state.wounds.length} / {state.slots}</dd></div>
          </dl>
          {target.editable && <Resolution state={state} save={save} demo={demo} />}
          {state.slots > 0 && <Wounds state={state} save={save} editable={target.editable} />}
          <Statuses state={state} save={save} editable={target.editable} />
        </>}
    </fieldset>
  </article>
}

const fields = [
  ['hp', 'Current HP'], ['maxHp', 'Max HP'], ['tempHp', 'Temp HP'], ['number', 'NPC # (optional)'],
  ['armor', 'Armor'], ['evasion', 'Evasion'],
] as const

function Setup({ state, save, cancel }: { state?: Combatant, save: Save, cancel: () => void }) {
  const [kind, setKind] = useState<Combatant['kind']>(state ? state.kind : 'PC')
  const [slots, setSlots] = useState(state?.slots.toString())
  const [error, setError] = useState('')
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const values = Object.fromEntries(fields.map(([field]) =>
      [field, data.get(field) === '' ? null : Number(data.get(field))]))
    const result = combatSchema.safeParse({
      ...values, kind, slots: Number(data.get('slots')),
      wounds: state?.wounds ?? pendingWounds(Number(data.get('wounds'))),
      statuses: state?.statuses ?? [],
    })
    if (result.success) save(result.data)
    else setError('Check that HP and wounds fit within their limits.')
  }

  return <form onSubmit={submit}>
    <p>{state ? 'Set values directly without resolving damage.' : 'Set starting values for this token.'}</p>
    <div className="row modes" role="group" aria-label="Combatant type">
      {combatantKinds.map(option =>
        <button type="button" key={option} aria-pressed={kind === option}
          onClick={() => setKind(option)}>{option}</button>)}
    </div>
    <div className="grid">
      {fields.map(([field, label]) => <label key={field}>{label}
        <input type="number" name={field} required={field !== 'number'} max={9999}
          min={field === 'maxHp' || field === 'number' ? 1 : 0}
          defaultValue={state?.[field] ?? (['hp', 'maxHp', 'number'].includes(field) ? '' : 0)} />
      </label>)}
      <label>Wound slots
        <input type="number" name="slots" required min={0} max={9999}
          value={slots ?? (kind ? kindRules[kind].defaultSlots : '')} onChange={event => setSlots(event.target.value)} />
      </label>
      {!state && <label>Mortal Wounds<input type="number" name="wounds" required min={0} max={9999} defaultValue={0} /></label>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="row">
      {state && <button type="button" onClick={cancel}>Cancel</button>}
      <button className="primary">{state ? 'Save values' : 'Start tracking'}</button>
    </div>
  </form>
}

function Resolution({ state, save, demo }: { state: Combatant, save: Save, demo: boolean }) {
  const [mode, setMode] = useState<'final' | 'raw' | 'heal'>('final')
  const [value, setValue] = useState(demo && state.hp === 7 ? '12' : '')
  const amount = Number(value)
  const heal = mode === 'heal'
  const preview = mode === 'raw' || !validAmount(value) ? null : heal
    ? { ...state, hp: Math.min(state.maxHp, state.hp + amount) }
    : damage(state, amount)
  const { submit, disabled } = resolutionForm(state, preview, save)

  return <div className="resolution">
    <div className="row modes">
      <button type="button" aria-pressed={mode === 'final'} onClick={() => setMode('final')}><Sword /> Final damage</button>
      <button type="button" aria-pressed={mode === 'raw'} onClick={() => setMode('raw')}>Raw damage</button>
      <button type="button" aria-pressed={heal} onClick={() => setMode('heal')}><Bandage /> Heal</button>
    </div>
    {mode === 'raw' ? <RawDamage state={state} save={save} cancel={() => setMode('final')} /> :
      <form onSubmit={submit}>
        <label htmlFor="amount">{heal ? 'Healing' : 'Final damage after Armor and Resistance'}</label>
        <div className="row">
          <AmountInput id="amount" value={value} onChange={setValue} />
          <button className="primary" disabled={disabled}>Apply {heal ? 'healing' : 'damage'}</button>
        </div>
        <output aria-live="polite">
          {preview ? <Outcome result={preview} /> : 'Enter an amount to preview the result.'}
        </output>
      </form>}
  </div>
}

function validAmount(value: string, min = 1) {
  const amount = Number(value)
  return value !== '' && Number.isInteger(amount) && amount >= min && amount <= 99999
}

function AmountInput({ id, value, onChange, min = 1 }: {
  id?: string, value: string, onChange: (value: string) => void, min?: number
}) {
  return <input id={id} required type="number" min={min} max={99999} value={value}
    placeholder="0" onChange={event => onChange(event.target.value)} />
}

function resolutionForm(state: Combatant, result: Combatant | null, save: Save) {
  const disabled = !result || (result.hp === state.hp && result.tempHp === state.tempHp &&
    result.wounds.length === state.wounds.length)
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!disabled) save(result)
  }
  return { submit, disabled }
}

function Outcome({ result }: { result: Combatant }) {
  return <span className="row"><ArrowRight /> {result.hp}/{result.maxHp} HP
    {' · '}{result.tempHp} temp · {result.wounds.length}/{result.slots} wounds · {standing(result)}
  </span>
}

type Armor = { mode: 'manual', value: string } | { mode: 'roll', dice: number[] } | { mode: 'bypass' }

function RawDamage({ state, save, cancel }: { state: Combatant, save: Save, cancel: () => void }) {
  const [value, setValue] = useState('')
  const [resistance, setResistance] = useState(false)
  const [armor, setArmor] = useState<Armor | undefined>(state.armor === 0 ? { mode: 'bypass' } : undefined)
  const reduction = armor?.mode === 'bypass' ? 0
    : armor?.mode === 'roll' ? armor.dice.reduce((sum, die) => sum + die, 0)
    : armor?.mode === 'manual' && validAmount(armor.value, 0) ? Number(armor.value) : null
  const preview = validAmount(value) && reduction !== null
    ? previewRawDamage(state, Number(value), reduction, resistance) : null
  const { submit, disabled } = resolutionForm(state, preview?.result ?? null, save)

  return <form className="raw" onSubmit={submit}>
    <div className="row">
      <label>Raw damage<AmountInput value={value} onChange={setValue} /></label>
      <label className="row resistance">
        <input type="checkbox" checked={resistance} onChange={event => setResistance(event.target.checked)} />
        Resistance (½)
      </label>
    </div>
    {state.armor > 0 && <div className="row armor" role="group" aria-label="Armor">
      Armor
      <button type="button" aria-pressed={armor?.mode === 'roll'}
        onClick={() => setArmor({ mode: 'roll', dice: rollArmor(state) })}>Roll {state.armor}d6</button>
      <button type="button" aria-pressed={armor?.mode === 'manual'}
        onClick={() => setArmor({ mode: 'manual', value: '' })}>Manual</button>
      <button type="button" aria-pressed={armor?.mode === 'bypass'}
        onClick={() => setArmor({ mode: 'bypass' })}>Bypass</button>
    </div>}
    {armor?.mode === 'manual' && <label className="row">Armor reduction
      <AmountInput min={0} value={armor.value} onChange={value => setArmor({ mode: 'manual', value })} />
    </label>}
    <output aria-live="polite">
      {armor?.mode === 'roll' && <span className="dice">Armor roll · {armor.dice.join(' + ')} = {reduction}</span>}
      {preview ? <>
        <span>{Number(value)} raw − {reduction} Armor → {preview.afterArmor}</span>
        <strong>{resistance && 'Resistance (½) → '}{preview.finalDamage} final damage</strong>
        <span>{preview.absorbed} absorbed by temp HP · {preview.hpSpent} to HP
          {preview.excess > 0 && ` · ${preview.excess} excess`}</span>
        <Outcome result={preview.result} />
      </> : !validAmount(value) ? 'Enter raw damage.' : 'Resolve Armor to preview the hit.'}
    </output>
    <div className="row">
      <button type="button" onClick={cancel}>Cancel</button>
      <button className="primary" disabled={disabled}>Apply damage</button>
    </div>
  </form>
}

function Wounds({ state, save, editable }: { state: Combatant, save: Save, editable: boolean }) {
  const [editing, setEditing] = useState<number>()
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (editing === undefined) return
    const name = String(new FormData(event.currentTarget).get('name')).trim() || null
    if (state.wounds[editing] === name) {
      setEditing(undefined)
      return
    }
    const wounds = [...state.wounds]
    wounds[editing] = name
    save({ ...state, wounds })
  }

  return <section>
    <div className="row">
      <h2>Mortal Wounds</h2>
      {editable && editing === undefined && state.wounds.length < state.slots &&
        <button className="subtle" onClick={() => setEditing(state.wounds.length)}><Plus /> Add wound</button>}
    </div>
    {editing !== undefined ? <form className="status-form" onSubmit={submit}>
      <label>Wound {editing + 1} name
        <input name="name" maxLength={48} defaultValue={state.wounds[editing] ?? ''} placeholder="Leave blank for pending" />
      </label>
      <div className="row">
        {editing < state.wounds.length &&
          <button type="button" onClick={() => save({ ...state, wounds: state.wounds.toSpliced(editing, 1) })}>
            Clear wound</button>}
        <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>
        <button className="primary">Save wound</button>
      </div>
    </form> : state.wounds.map((name, i) =>
      <button key={i} className="effect" onClick={() => setEditing(i)}>
        <span>Wound {i + 1}</span>
        <strong className={name === null ? 'pending' : undefined}>{name ?? 'Pending'}</strong>
        {editable && <Pencil />}
      </button>)}
  </section>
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
