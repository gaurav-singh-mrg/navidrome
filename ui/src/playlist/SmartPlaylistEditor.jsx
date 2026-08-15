import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInput, useNotify, useTranslate } from 'react-admin'
import {
  Button,
  IconButton,
  MenuItem,
  TextField,
  Typography,
  makeStyles,
} from '@material-ui/core'
import Autocomplete from '@material-ui/lab/Autocomplete'
import AddIcon from '@material-ui/icons/Add'
import DeleteOutlineIcon from '@material-ui/icons/DeleteOutline'
import { humanize } from 'inflection'
import { httpClient } from '../dataProvider'
import { REST_URL } from '../consts'
import {
  CONJUNCTIONS,
  criteriaToForm,
  defaultValueFor,
  formToCriteria,
  inputTypeFor,
  operatorsFor,
} from './rules'

const EMPTY_RULE = { field: '', operator: '', value: '' }

const EMPTY_FORM = {
  conjunction: 'all',
  rules: [EMPTY_RULE],
  sort: '',
  order: 'asc',
  limit: null,
  refreshDelay: '',
}

const useStyles = makeStyles((theme) => ({
  root: { width: '100%' },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(1),
  },
  field: { minWidth: 220, flex: '1 1 220px' },
  operator: { minWidth: 160 },
  value: { minWidth: 160, flex: '1 1 160px' },
  options: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginTop: theme.spacing(2),
  },
  narrow: { width: 120 },
  message: { margin: theme.spacing(1, 0) },
}))

// The field list depends on the server's configured roles and mappings.yaml tags,
// so it is fetched rather than hardcoded.
// ponytail: cached for the lifetime of the page and never invalidated — the list
// only changes on a server restart, so reload the page after a config change.
let cachedFields = null

const useCriteriaFields = () => {
  const notify = useNotify()
  const [fields, setFields] = useState(cachedFields)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (cachedFields) return
    httpClient(`${REST_URL}/criteria/fields`)
      .then(({ json }) => {
        cachedFields = json
        setFields(json)
      })
      .catch(() => {
        setFailed(true)
        notify('resources.playlist.smart.loadFieldsError', 'warning')
      })
  }, [notify])

  return { fields, failed }
}

/** At least one complete rule, otherwise the playlist would save as a regular one. */
const validateRules = (value) =>
  value ? undefined : 'resources.playlist.smart.rulesRequired'

const SmartPlaylistEditor = ({ source = 'rules', ...rest }) => {
  const classes = useStyles()
  const translate = useTranslate()
  const { input } = useInput({ source, validate: validateRules, ...rest })
  const { fields, failed } = useCriteriaFields()

  const fieldsByName = useMemo(
    () => Object.fromEntries((fields || []).map((f) => [f.name, f])),
    [fields],
  )
  const fieldNames = useMemo(() => (fields || []).map((f) => f.name), [fields])

  // Read the stored criteria once: after that the local form is the source of
  // truth, since formToCriteria drops half-filled rows the user is still typing.
  //
  // `unsupported` is decided here too, and never recomputed. It means "what was
  // already saved cannot be represented by the flat builder" (nested groups,
  // playlist rules) — editing would silently destroy it, so the form is not
  // rendered at all. Deriving it from the live field value instead would make
  // the builder vanish on the create page as soon as the first rule completes.
  const [initial] = useState(() => {
    const stored = input.value
    const form = criteriaToForm(stored)
    return { form, unsupported: Boolean(stored) && form === null }
  })
  const [form, setForm] = useState(initial.form || EMPTY_FORM)
  const { unsupported } = initial

  const onChangeRef = useRef(input.onChange)
  onChangeRef.current = input.onChange
  useEffect(() => {
    if (unsupported) return
    onChangeRef.current(formToCriteria(form, fieldsByName))
  }, [form, fieldsByName, unsupported])

  const labelFor = useCallback(
    (name) =>
      translate(`resources.playlist.smart.criteria.${name}`, {
        _: humanize(name),
      }),
    [translate],
  )

  const updateRule = useCallback(
    (index, patch) =>
      setForm((f) => ({
        ...f,
        rules: f.rules.map((r, i) => (i === index ? { ...r, ...patch } : r)),
      })),
    [],
  )

  const handleFieldChange = useCallback(
    (index, name) => {
      const field = fieldsByName[name]
      const operators = operatorsFor(field)
      setForm((f) => ({
        ...f,
        // Rebuilt, not merged: spreading the old row would carry `value2` over
        // from a range rule on the previous field and serialize a bound the user
        // never typed for this one.
        rules: f.rules.map((r, i) =>
          i === index
            ? {
                field: name || '',
                // Keep the operator when the new field still supports it.
                operator: operators.includes(r.operator)
                  ? r.operator
                  : operators[0] || '',
                value: defaultValueFor(field),
              }
            : r,
        ),
      }))
    },
    [fieldsByName],
  )

  if (unsupported) {
    return (
      <Typography
        variant="body2"
        color="textSecondary"
        className={classes.message}
      >
        {translate('resources.playlist.smart.unsupportedRules')}
      </Typography>
    )
  }

  if (failed) {
    return (
      <Typography variant="body2" color="error" className={classes.message}>
        {translate('resources.playlist.smart.loadFieldsError')}
      </Typography>
    )
  }

  if (!fields) {
    return (
      <Typography
        variant="body2"
        color="textSecondary"
        className={classes.message}
      >
        {translate('ra.page.loading')}
      </Typography>
    )
  }

  const renderValue = (rule, index) => {
    const field = fieldsByName[rule.field]
    const type = inputTypeFor(field, rule.operator)
    const set = (patch) => updateRule(index, patch)

    switch (type) {
      case 'none':
        return null
      case 'boolean':
        return (
          <TextField
            select
            id={`rule-${index}-value`}
            variant="outlined"
            size="small"
            className={classes.value}
            label={translate('resources.playlist.smart.value')}
            value={
              rule.value === true || rule.value === 'true' ? 'true' : 'false'
            }
            onChange={(e) => set({ value: e.target.value === 'true' })}
          >
            <MenuItem value="true">{translate('ra.boolean.true')}</MenuItem>
            <MenuItem value="false">{translate('ra.boolean.false')}</MenuItem>
          </TextField>
        )
      case 'days':
        return (
          <TextField
            type="number"
            id={`rule-${index}-value`}
            variant="outlined"
            size="small"
            className={classes.value}
            label={translate('resources.playlist.smart.days')}
            inputProps={{ min: 1 }}
            value={rule.value ?? ''}
            onChange={(e) => set({ value: e.target.value })}
          />
        )
      case 'range': {
        const inputType = field?.type === 'date' ? 'date' : 'number'
        return (
          <>
            <TextField
              type={inputType}
              id={`rule-${index}-value`}
              variant="outlined"
              size="small"
              className={classes.value}
              label={translate('resources.playlist.smart.from')}
              InputLabelProps={{ shrink: true }}
              value={rule.value ?? ''}
              onChange={(e) => set({ value: e.target.value })}
            />
            <TextField
              type={inputType}
              id={`rule-${index}-value2`}
              variant="outlined"
              size="small"
              className={classes.value}
              label={translate('resources.playlist.smart.to')}
              InputLabelProps={{ shrink: true }}
              value={rule.value2 ?? ''}
              onChange={(e) => set({ value2: e.target.value })}
            />
          </>
        )
      }
      default:
        return (
          <TextField
            type={
              type === 'number' ? 'number' : type === 'date' ? 'date' : 'text'
            }
            id={`rule-${index}-value`}
            variant="outlined"
            size="small"
            className={classes.value}
            label={translate('resources.playlist.smart.value')}
            InputLabelProps={type === 'date' ? { shrink: true } : undefined}
            value={rule.value ?? ''}
            onChange={(e) => set({ value: e.target.value })}
          />
        )
    }
  }

  return (
    <div className={classes.root}>
      <div className={classes.row}>
        <TextField
          select
          id="rule-conjunction"
          variant="outlined"
          size="small"
          className={classes.narrow}
          label={translate('resources.playlist.smart.match')}
          value={form.conjunction}
          onChange={(e) =>
            setForm((f) => ({ ...f, conjunction: e.target.value }))
          }
        >
          {CONJUNCTIONS.map((c) => (
            <MenuItem key={c} value={c}>
              {translate(`resources.playlist.smart.conjunction.${c}`)}
            </MenuItem>
          ))}
        </TextField>
        <Typography variant="body1">
          {translate('resources.playlist.smart.ofTheFollowing')}
        </Typography>
      </div>

      {form.rules.map((rule, index) => {
        const operators = operatorsFor(fieldsByName[rule.field])
        return (
          <div className={classes.row} key={index}>
            <Autocomplete
              id={`rule-${index}-field`}
              className={classes.field}
              options={fieldNames}
              getOptionLabel={labelFor}
              value={rule.field || null}
              onChange={(_, name) => handleFieldChange(index, name)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  variant="outlined"
                  size="small"
                  label={translate('resources.playlist.smart.field')}
                />
              )}
            />
            <TextField
              select
              id={`rule-${index}-operator`}
              variant="outlined"
              size="small"
              className={classes.operator}
              label={translate('resources.playlist.smart.operator')}
              disabled={!operators.length}
              value={rule.operator || ''}
              onChange={(e) => updateRule(index, { operator: e.target.value })}
            >
              {operators.map((op) => (
                <MenuItem key={op} value={op}>
                  {translate(`resources.playlist.smart.operators.${op}`)}
                </MenuItem>
              ))}
            </TextField>
            {renderValue(rule, index)}
            <IconButton
              size="small"
              aria-label={translate('ra.action.remove')}
              disabled={form.rules.length === 1}
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  rules: f.rules.filter((_, i) => i !== index),
                }))
              }
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </div>
        )
      })}

      <Button
        size="small"
        startIcon={<AddIcon />}
        onClick={() =>
          setForm((f) => ({ ...f, rules: [...f.rules, EMPTY_RULE] }))
        }
      >
        {translate('resources.playlist.smart.addRule')}
      </Button>

      <div className={classes.options}>
        <Autocomplete
          id="rule-sort"
          className={classes.field}
          options={fieldNames}
          getOptionLabel={labelFor}
          value={form.sort || null}
          onChange={(_, name) => setForm((f) => ({ ...f, sort: name || '' }))}
          renderInput={(params) => (
            <TextField
              {...params}
              variant="outlined"
              size="small"
              label={translate('resources.playlist.smart.sortBy')}
            />
          )}
        />
        <TextField
          select
          variant="outlined"
          size="small"
          id="rule-order"
          className={classes.narrow}
          label={translate('resources.playlist.smart.order')}
          disabled={!form.sort}
          value={form.order}
          onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))}
        >
          <MenuItem value="asc">
            {translate('resources.playlist.smart.asc')}
          </MenuItem>
          <MenuItem value="desc">
            {translate('resources.playlist.smart.desc')}
          </MenuItem>
        </TextField>
        <TextField
          type="number"
          variant="outlined"
          size="small"
          id="rule-limit"
          className={classes.narrow}
          label={translate('resources.playlist.smart.limit')}
          inputProps={{ min: 1 }}
          value={form.limit ?? ''}
          onChange={(e) =>
            setForm((f) => ({ ...f, limit: e.target.value || null }))
          }
        />
        <TextField
          variant="outlined"
          size="small"
          id="rule-refresh-delay"
          className={classes.narrow}
          label={translate('resources.playlist.smart.refreshDelay')}
          placeholder="1h"
          helperText={translate('resources.playlist.smart.refreshDelayHelp')}
          value={form.refreshDelay}
          onChange={(e) =>
            setForm((f) => ({ ...f, refreshDelay: e.target.value }))
          }
        />
      </div>
    </div>
  )
}

export default SmartPlaylistEditor
