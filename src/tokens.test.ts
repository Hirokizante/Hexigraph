import { describe, expect, it } from 'vitest'
import { bandit, damage } from './combat'
import { inspect, key, prepare, writeDraft, type Target } from './tokens'

const target: Target = { id: 'a', name: 'Bandit', record: null, editable: true }
function token() {
  return {
    id: target.id, name: target.name, type: 'IMAGE', layer: 'CHARACTER' as const,
    metadata: { unrelated: 42 }, visible: true,
  }
}

describe('token metadata', () => {
  it('initializes only the selected token and preserves other extensions', () => {
    const item = token()
    expect(inspect(item)).toBeNull()
    const next = prepare(target, bandit)
    writeDraft(item, target, next)
    expect(inspect(item)).toEqual(next)
    expect(item.metadata.unrelated).toBe(42)
    expect(inspect(token())).toBeNull()
  })

  it('refuses an outdated preview even if the revision number matches', () => {
    const a = { ...target, record: prepare(target, bandit) }
    const item = token()
    writeDraft(item, target, prepare(target, bandit))
    const next = prepare(a, damage(bandit, 12))
    expect(next.revision).toBe(2)
    expect(() => writeDraft(item, a, next)).toThrow()
    expect(inspect(item)?.state.hp).toBe(7)
  })

  it('refuses a different, missing, hidden, read-only or unsupported token', () => {
    const next = prepare(target, bandit)
    for (const item of [undefined, { ...token(), id: 'b' }, { ...token(), visible: false },
      { ...token(), type: 'TEXT' }, { ...token(), layer: 'MAP' as const },
      { ...token(), metadata: { [key]: { ...next, version: 2 } } }]) {
      expect(() => writeDraft(item, target, next)).toThrow()
    }
    expect(() => writeDraft(token(), { ...target, editable: false }, next)).toThrow()
  })
})
