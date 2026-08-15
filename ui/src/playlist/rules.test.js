import { describe, it, expect } from 'vitest'
import {
  criteriaToForm,
  defaultValueFor,
  formToCriteria,
  operatorsFor,
  inputTypeFor,
} from './rules'

const fields = {
  loved: { name: 'loved', type: 'boolean', supportsMissing: false },
  playcount: { name: 'playcount', type: 'number', supportsMissing: false },
  year: { name: 'year', type: 'number', supportsMissing: false },
  title: { name: 'title', type: 'string', supportsMissing: false },
  lyrics: { name: 'lyrics', type: 'string', supportsMissing: true },
  lastplayed: { name: 'lastplayed', type: 'date', supportsMissing: false },
}

describe('criteriaToForm', () => {
  it('parses a flat "all" group with its sort and limit', () => {
    const form = criteriaToForm({
      all: [{ is: { loved: true } }, { gt: { playcount: 5 } }],
      sort: 'playcount',
      order: 'desc',
      limit: 25,
    })

    expect(form).toEqual({
      conjunction: 'all',
      rules: [
        { field: 'loved', operator: 'is', value: true },
        { field: 'playcount', operator: 'gt', value: 5 },
      ],
      sort: 'playcount',
      order: 'desc',
      limit: 25,
      refreshDelay: '',
    })
  })

  it('splits a range operator into two values', () => {
    const form = criteriaToForm({
      all: [{ inTheRange: { year: [1980, 1990] } }],
    })

    expect(form.rules).toEqual([
      { field: 'year', operator: 'inTheRange', value: 1980, value2: 1990 },
    ])
  })

  it('detects an "any" group', () => {
    expect(criteriaToForm({ any: [{ is: { loved: true } }] }).conjunction).toBe(
      'any',
    )
  })

  it('returns null for nested groups, which the flat builder cannot represent', () => {
    expect(
      criteriaToForm({
        all: [{ is: { loved: true } }, { any: [{ is: { year: 1994 } }] }],
      }),
    ).toBeNull()
  })

  it('returns null for operators the builder does not offer', () => {
    expect(criteriaToForm({ all: [{ inPlaylist: { id: 'abc' } }] })).toBeNull()
  })

  it('returns null when there are no rules at all', () => {
    expect(criteriaToForm(null)).toBeNull()
    expect(criteriaToForm({ sort: 'title' })).toBeNull()
  })
})

describe('formToCriteria', () => {
  it('round-trips a criteria through the form and back', () => {
    const original = {
      all: [{ is: { loved: true } }, { inTheRange: { year: [1980, 1990] } }],
      sort: 'playcount',
      order: 'desc',
      limit: 25,
      refreshDelay: '1h',
    }

    expect(formToCriteria(criteriaToForm(original), fields)).toEqual(original)
  })

  it('coerces string inputs to the field type', () => {
    const criteria = formToCriteria(
      {
        conjunction: 'all',
        rules: [
          { field: 'playcount', operator: 'gt', value: '5' },
          { field: 'loved', operator: 'is', value: 'true' },
        ],
      },
      fields,
    )

    expect(criteria).toEqual({
      all: [{ gt: { playcount: 5 } }, { is: { loved: true } }],
    })
  })

  it('gives isMissing/isPresent their implicit true value', () => {
    const criteria = formToCriteria(
      {
        conjunction: 'all',
        rules: [{ field: 'lyrics', operator: 'isPresent' }],
      },
      fields,
    )

    expect(criteria).toEqual({ all: [{ isPresent: { lyrics: true } }] })
  })

  it('sends day counts as numbers regardless of the field type', () => {
    const criteria = formToCriteria(
      {
        conjunction: 'all',
        rules: [{ field: 'lastplayed', operator: 'inTheLast', value: '30' }],
      },
      fields,
    )

    expect(criteria).toEqual({ all: [{ inTheLast: { lastplayed: 30 } }] })
  })

  it('drops incomplete rows', () => {
    const criteria = formToCriteria(
      {
        conjunction: 'any',
        rules: [
          { field: 'title', operator: 'contains', value: '' },
          { field: 'year', operator: 'inTheRange', value: 1980, value2: null },
          { field: 'loved', operator: 'is', value: true },
        ],
      },
      fields,
    )

    expect(criteria).toEqual({ any: [{ is: { loved: true } }] })
  })

  it('returns null when no complete rule is left, since empty criteria are rejected', () => {
    expect(formToCriteria({ conjunction: 'all', rules: [] }, fields)).toBeNull()
    expect(
      formToCriteria(
        { conjunction: 'all', rules: [{ field: 'title', operator: 'is' }] },
        fields,
      ),
    ).toBeNull()
  })

  it('omits sort, limit and refreshDelay when unset', () => {
    const criteria = formToCriteria(
      {
        conjunction: 'all',
        rules: [{ field: 'loved', operator: 'is', value: true }],
        sort: '',
        limit: null,
        refreshDelay: '',
      },
      fields,
    )

    expect(criteria).toEqual({ all: [{ is: { loved: true } }] })
  })

  it('keeps a false boolean value, which is a real filter and not an empty row', () => {
    const criteria = formToCriteria(
      {
        conjunction: 'all',
        rules: [{ field: 'loved', operator: 'is', value: false }],
      },
      fields,
    )

    expect(criteria).toEqual({ all: [{ is: { loved: false } }] })
  })
})

describe('operatorsFor', () => {
  it('offers isMissing/isPresent only on fields that support them', () => {
    expect(operatorsFor(fields.lyrics)).toContain('isMissing')
    expect(operatorsFor(fields.title)).not.toContain('isMissing')
  })

  it('offers date-only operators on date fields', () => {
    expect(operatorsFor(fields.lastplayed)).toContain('inTheLast')
    expect(operatorsFor(fields.playcount)).not.toContain('inTheLast')
  })
})

describe('defaultValueFor', () => {
  it('starts a boolean field at false so the rule is not dropped as incomplete', () => {
    // The boolean input renders "No" from the moment the field is picked, so an
    // empty value would silently discard a rule the user can see on screen.
    const rule = {
      field: 'loved',
      operator: 'is',
      value: defaultValueFor(fields.loved),
    }

    expect(
      formToCriteria({ conjunction: 'all', rules: [rule] }, fields),
    ).toEqual({ all: [{ is: { loved: false } }] })
  })

  it('starts other field types empty, so they stay incomplete until filled', () => {
    expect(defaultValueFor(fields.title)).toBe('')
    expect(defaultValueFor(fields.playcount)).toBe('')
    expect(defaultValueFor(undefined)).toBe('')
  })
})

describe('inputTypeFor', () => {
  it('picks the widget from the operator first, then the field type', () => {
    expect(inputTypeFor(fields.lyrics, 'isMissing')).toBe('none')
    expect(inputTypeFor(fields.lastplayed, 'inTheLast')).toBe('days')
    expect(inputTypeFor(fields.year, 'inTheRange')).toBe('range')
    expect(inputTypeFor(fields.year, 'gt')).toBe('number')
    expect(inputTypeFor(fields.lastplayed, 'before')).toBe('date')
  })
})
