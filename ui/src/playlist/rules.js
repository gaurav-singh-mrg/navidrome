// Conversion between the smart playlist criteria JSON stored on `playlist.rules`
// and the flat shape the rule builder form works with.
//
// The criteria JSON looks like:
//   { "all": [ {"is": {"loved": true}}, {"gt": {"playcount": 5}} ],
//     "sort": "playcount", "order": "desc", "limit": 25, "refreshDelay": "1h" }
//
// ponytail: flat rule lists only — one top-level all/any, no nested groups.
// Hand-written .nsp files that nest are detected (criteriaToForm returns null)
// and left read-only rather than being silently flattened on save.

export const CONJUNCTIONS = ['all', 'any']

const OPERATORS_BY_TYPE = {
  string: ['is', 'isNot', 'contains', 'notContains', 'startsWith', 'endsWith'],
  number: ['is', 'isNot', 'gt', 'lt', 'inTheRange'],
  date: [
    'is',
    'isNot',
    'before',
    'after',
    'inTheRange',
    'inTheLast',
    'notInTheLast',
  ],
  boolean: ['is', 'isNot'],
}

// isMissing/isPresent carry an implicit `true` and render no value input.
const MISSING_OPERATORS = ['isMissing', 'isPresent']

// inTheRange takes a [min, max] pair, so its row renders two inputs.
const RANGE_OPERATORS = ['inTheRange']

// inTheLast/notInTheLast take a number of days, whatever the field's own type.
const DAYS_OPERATORS = ['inTheLast', 'notInTheLast']

const EDITABLE_OPERATORS = new Set([
  ...Object.values(OPERATORS_BY_TYPE).flat(),
  ...MISSING_OPERATORS,
])

export const isRangeOperator = (op) => RANGE_OPERATORS.includes(op)
export const isMissingOperator = (op) => MISSING_OPERATORS.includes(op)
export const isDaysOperator = (op) => DAYS_OPERATORS.includes(op)

/** Operators offered for a field, given its metadata from /api/criteria/fields. */
export const operatorsFor = (field) => {
  if (!field) return []
  const base = OPERATORS_BY_TYPE[field.type] || OPERATORS_BY_TYPE.string
  return field.supportsMissing ? [...base, ...MISSING_OPERATORS] : base
}

/** The input widget a rule row needs: 'none', 'range', 'days', or the field type. */
export const inputTypeFor = (field, operator) => {
  if (isMissingOperator(operator)) return 'none'
  if (isDaysOperator(operator)) return 'days'
  if (isRangeOperator(operator)) return 'range'
  return field?.type || 'string'
}

/**
 * The value a freshly picked field starts with. Booleans must start at `false`
 * rather than empty: their input renders a No/Yes select that already shows
 * "No", and an empty value would make formToCriteria drop a rule the user can
 * plainly see.
 */
export const defaultValueFor = (field) =>
  field?.type === 'boolean' ? false : ''

const coerce = (value, type) => {
  if (value === '' || value === null || value === undefined) return value
  if (type === 'number') {
    const n = Number(value)
    return Number.isFinite(n) ? n : value
  }
  if (type === 'boolean') return value === true || value === 'true'
  return value
}

const parseRule = (entry) => {
  const operators = Object.keys(entry || {})
  if (operators.length !== 1) return null
  const operator = operators[0]
  if (!EDITABLE_OPERATORS.has(operator)) return null

  const fields = Object.keys(entry[operator] || {})
  if (fields.length !== 1) return null
  const field = fields[0]

  const raw = entry[operator][field]
  if (isRangeOperator(operator)) {
    if (!Array.isArray(raw) || raw.length !== 2) return null
    return { field, operator, value: raw[0], value2: raw[1] }
  }
  if (Array.isArray(raw)) return null
  return { field, operator, value: raw }
}

/**
 * Converts stored criteria into form state. Returns null when the criteria can't
 * be represented by the flat builder, so callers can fall back to read-only.
 */
export const criteriaToForm = (criteria) => {
  if (!criteria) return null
  const conjunction = Array.isArray(criteria.any) ? 'any' : 'all'
  const entries = criteria[conjunction]
  if (!Array.isArray(entries)) return null

  const rules = []
  for (const entry of entries) {
    const rule = parseRule(entry)
    if (!rule) return null
    rules.push(rule)
  }

  return {
    conjunction,
    rules,
    sort: criteria.sort || '',
    order: criteria.order || 'asc',
    limit: criteria.limit ?? null,
    refreshDelay: criteria.refreshDelay || '',
  }
}

const ruleToExpression = (rule, fieldsByName) => {
  const { field, operator } = rule
  const type = fieldsByName?.[field]?.type

  if (isMissingOperator(operator)) {
    return { [operator]: { [field]: true } }
  }
  if (isDaysOperator(operator)) {
    return { [operator]: { [field]: coerce(rule.value, 'number') } }
  }
  if (isRangeOperator(operator)) {
    return {
      [operator]: {
        [field]: [coerce(rule.value, type), coerce(rule.value2, type)],
      },
    }
  }
  return { [operator]: { [field]: coerce(rule.value, type) } }
}

const isComplete = (rule) => {
  if (!rule?.field || !rule?.operator) return false
  if (isMissingOperator(rule.operator)) return true
  const empty = (v) => v === '' || v === null || v === undefined
  if (isRangeOperator(rule.operator))
    return !empty(rule.value) && !empty(rule.value2)
  return !empty(rule.value)
}

/**
 * Converts form state back into criteria JSON. Incomplete rows are dropped, so a
 * half-filled row a user added and abandoned doesn't produce invalid criteria.
 * Returns null when nothing usable is left — the backend rejects an empty group.
 */
export const formToCriteria = (form, fieldsByName) => {
  const rules = (form?.rules || [])
    .filter(isComplete)
    .map((rule) => ruleToExpression(rule, fieldsByName))
  if (!rules.length) return null

  const conjunction = CONJUNCTIONS.includes(form.conjunction)
    ? form.conjunction
    : 'all'
  const criteria = { [conjunction]: rules }

  if (form.sort) {
    criteria.sort = form.sort
    criteria.order = form.order === 'desc' ? 'desc' : 'asc'
  }
  const limit = Number(form.limit)
  if (Number.isFinite(limit) && limit > 0) criteria.limit = limit
  if (form.refreshDelay) criteria.refreshDelay = form.refreshDelay

  return criteria
}
