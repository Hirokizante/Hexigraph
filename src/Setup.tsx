import { useEffect, useState, type SubmitEvent } from 'react'
import { combatantKinds, combatSchema, formatRounds, kindRules, pendingWounds, type Combatant } from './combat'
import { deletePreset, readPresets, savePreset, type Preset } from './presets'
import { reviewPlacement, type Review } from './placement'
import type { Target } from './tokens'

type UpdatePresets = (change: () => Preset[]) => boolean

export function Presets({ targets, presets, close, save, apply, onPresets }: {
  onPresets: UpdatePresets
  targets: Target[]
  apply: (review: Review) => void
  presets: Preset[], close: () => void, save: (state: Combatant) => void,
}) {
  const current = targets.length === 1 ? targets[0]?.record?.state : undefined
  const [selectedId, select] = useState<string>()
  const selected = presets.find(p => p.id === selectedId)
  const [action, setAction] = useState<'edit' | 'delete'>()
  if (selected && action === 'edit') {
    return <Setup preset={selected} name={selected.name} save={save} cancel={() => setAction(undefined)}
      onPresets={change => {
        const saved = onPresets(change)
        if (saved) setAction(undefined)
        return saved
      }} />
  }
  if (selected && action === 'delete') {
    return <section>
      <h2>Delete {selected.name}?</h2>
      <p>Placed combatants will keep their values.</p>
      <div className="row">
        <button onClick={() => setAction(undefined)}>Cancel</button>
        <button onClick={() => {
          if (!onPresets(() => deletePreset(selected))) return
          select(undefined)
          setAction(undefined)
        }}>Confirm deletion</button>
      </div>
    </section>
  }
  return <section>
    <div className="row">
      <h2>Presets</h2>
      <button onClick={close}>Cancel</button>
    </div>
    <p>Local to this browser. Clearing site data erases presets.</p>
    {!presets.length && <p>Choose Save as preset during setup or when editing a token.</p>}
    {presets.map(preset => <button key={preset.id} className="effect" aria-pressed={selected === preset} onClick={() => select(preset.id)}>
      <strong>{preset.name}</strong><span>{preset.vitals.kind}</span>
    </button>)}
    {selected && <>
      {current && <Summary title="Current" state={current} details={current.placement} />}
      <Summary title="After placement" state={selected.vitals} details={selected} />
      <div className="row preset-actions">
        <button onClick={() => setAction('edit')}>Edit preset</button>
        <button onClick={() => setAction('delete')}>Delete preset</button>
      </div>
      <Placement key={selected.id} preset={selected} targets={targets} apply={review => {
        if (onPresets(() => readPresets(selected))) apply(review)
      }} />
    </>}
  </section>
}

function mixedFields(targets: Target[]) {
  const fields = {
    hp: 'HP', maxHp: 'Max HP', tempHp: 'Temp HP', armor: 'Armor', evasion: 'Evasion',
    kind: 'type', number: 'NPC number', slots: 'wound slots', wounds: 'wounds', statuses: 'statuses',
  }
  const mixed = (Object.keys(fields) as Array<keyof typeof fields>).filter(field =>
    new Set(targets.map(t => JSON.stringify(t.record?.state[field]))).size > 1)
  return mixed.map(field => fields[field]).join(', ')
}

function Placement({ preset, targets, apply }: {
  preset: Preset, targets: Target[], apply: (review: Review) => void,
}) {
  const [review, setReview] = useState<Review>()
  const [error, setError] = useState('')
  useEffect(() => {
    reviewPlacement(preset, targets).then(setReview, e => setError(e.message || 'Cannot preview placement.'))
  }, [preset])
  if (error) return <p role="alert">{error}</p>
  if (!review) return <p>Checking selection…</p>
  const eligible = review.rows.map(row => row.target).filter(t => t.editable)
  const replacing = eligible.some(target => target.record)
  const mixed = mixedFields(eligible)
  return <>
    {mixed && <p>Mixed values · {mixed}</p>}
    <ul className="selection">{review.rows.map(({ target, number }) => <li key={target.id}>
      {target.name}{target.editable ? <> → <strong>{preset.name}{number && ' ' + number}</strong>
        {targets.length > 1 && target.record &&
          <Summary title="Replace" state={target.record.state} details={target.record.state.placement} />}
      </> : <span> · Skip · {target.readOnlyReason}</span>}
    </li>)}</ul>
    {replacing && <p>Replacing a combatant clears its previous number and statuses.</p>}
    <div className="row">
      <button className="primary" disabled={!eligible.length} onClick={() => apply(review)}>
        {replacing && targets.length === 1 ? 'Replace combatant' : 'Apply preset'}
      </button>
    </div>
  </>
}

function Summary({ title, state, details }: {
  title: string, state: Combatant | Preset['vitals'], details?: Pick<Preset, 'name' | 'template' | 'faction'>,
}) {
  const number = 'number' in state && state.number
  return <div className="summary">
    <strong>{title}{details && ' · ' + details.name}</strong>
    {details && <div>{[details.template, details.faction].filter(Boolean).join(' · ')}</div>}
    <div>{state.kind ?? 'Type unset'}{number && ' #' + number} · {state.hp}/{state.maxHp} HP · {state.tempHp} temp</div>
    <div>{state.armor} Armor · {state.evasion} Evasion · {state.wounds.length}/{state.slots} wounds</div>
    {state.wounds.some(Boolean) && <div>{state.wounds.map(name => name ?? 'Pending').join(', ')}</div>}
    {'statuses' in state && state.statuses.map((status, index) =>
      <div key={index}>{status.name} ×{status.stacks} · {formatRounds(status.rounds)}</div>)}
  </div>
}

const fields = [
  ['hp', 'Current HP'], ['maxHp', 'Max HP'], ['tempHp', 'Temp HP'], ['number', 'NPC # (optional)'],
  ['armor', 'Armor'], ['evasion', 'Evasion'],
] as const

export function Setup({ state, save, cancel, name, onPresets, preset }: {
  preset?: Preset
  state?: Combatant, save: (state: Combatant) => void, cancel: () => void,
  name: string, onPresets?: UpdatePresets,
}) {
  const [editingPreset, setEditingPreset] = useState(!!preset)
  const initial = preset?.vitals ?? state
  const details = preset ?? state?.placement
  const [kind, setKind] = useState<Combatant['kind']>(initial ? initial.kind : 'PC')
  const [slots, setSlots] = useState(initial?.slots.toString())
  const [error, setError] = useState('')
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const values = Object.fromEntries(fields.map(([field]) =>
      [field, data.get(field) ? Number(data.get(field)) : null]))
    const woundCount = Number(data.get('wounds'))
    const wounds = initial?.wounds.slice(0, woundCount) ?? []
    const result = combatSchema.safeParse({
      ...values, kind, slots: Number(data.get('slots')),
      wounds: state?.wounds ?? wounds.concat(pendingWounds(woundCount - wounds.length)),
      statuses: state?.statuses ?? [], placement: state?.placement,
    })
    if (!result.success) return setError('Check that HP and wounds fit within their limits.')
    if (!editingPreset) return save(result.data)
    if (!kind) return setError('Choose PC or NPC for this preset.')
    onPresets?.(() => savePreset({
      name: String(data.get('name')), template: String(data.get('template')), faction: String(data.get('faction')),
    }, result.data, preset))
  }

  return <form className={editingPreset ? 'preset-form' : undefined} onSubmit={submit}>
    {editingPreset ? <>
      <label>Preset name<input name="name" required pattern=".*\S.*" maxLength={64} defaultValue={details?.name ?? name.slice(0, 64)} /></label>
      <div className="grid">
        <label>Template (optional)<input name="template" defaultValue={details?.template} maxLength={64} /></label>
        <label>Faction (optional)<input name="faction" defaultValue={details?.faction} maxLength={64} /></label>
      </div>
    </> : <p>{state ? 'Set values directly without resolving damage.' : 'Set starting values for this token.'}</p>}
    <div className="row modes" role="group" aria-label="Combatant type">
      {combatantKinds.map(option =>
        <button type="button" key={option} aria-pressed={kind === option}
          onClick={() => setKind(option)}>{option}</button>)}
    </div>
    <div className="grid">
      {fields.map(([field, label]) => <label key={field} hidden={editingPreset && field === 'number'}>{label}
        <input type="number" name={field} disabled={editingPreset && field === 'number'} required={field !== 'number'} max={9999}
          min={field === 'maxHp' || field === 'number' ? 1 : 0}
          defaultValue={(field === 'number' ? state?.number : initial?.[field]) ?? (['hp', 'maxHp', 'number'].includes(field) ? '' : 0)} />
      </label>)}
      <label>Wound slots
        <input type="number" name="slots" required min={0} max={9999}
          value={slots ?? (kind ? kindRules[kind].defaultSlots : '')} onChange={event => setSlots(event.target.value)} />
      </label>
      {!state && <label>Mortal Wounds<input type="number" name="wounds" required min={0} max={9999} defaultValue={initial?.wounds.length ?? 0} /></label>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="row" key={String(editingPreset)}>
      {editingPreset ? <>
        <button type="button" onClick={preset ? cancel : () => setEditingPreset(false)}>Cancel</button>
        <button className="primary">Save preset</button>
      </> : <>
        {state && <button type="button" onClick={cancel}>Cancel</button>}
        {onPresets && <button type="button" onClick={() => setEditingPreset(true)}>Save as preset</button>}
        <button className="primary">{state ? 'Save values' : 'Start tracking'}</button>
      </>}
    </div>
  </form>
}
