import * as React from 'react'
import { TestContext } from 'ra-test'
import { Form } from 'react-final-form'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { describe, afterEach, it, expect, vi } from 'vitest'
import SmartPlaylistEditor from './SmartPlaylistEditor'

const mockFields = [
  { name: 'loved', type: 'boolean', supportsMissing: false },
  { name: 'playcount', type: 'number', supportsMissing: false },
  { name: 'title', type: 'string', supportsMissing: false },
]

vi.mock('../dataProvider', () => ({
  httpClient: vi.fn(() => Promise.resolve({ json: mockFields })),
}))

const renderEditor = (initialRules) => {
  const onSubmit = vi.fn()
  let latest = null
  let formApi = null

  render(
    <TestContext>
      <Form
        onSubmit={onSubmit}
        initialValues={{ rules: initialRules }}
        render={({ values, form }) => {
          latest = values
          formApi = form
          return <SmartPlaylistEditor source="rules" resource="playlist" />
        }}
      />
    </TestContext>,
  )

  return { values: () => latest, form: () => formApi }
}

describe('<SmartPlaylistEditor />', () => {
  afterEach(cleanup)

  it('renders the rule builder once the field list arrives', async () => {
    renderEditor(undefined)

    // TestContext has no translations, so the raw i18n keys are rendered.
    await waitFor(() =>
      expect(
        screen.getByLabelText('resources.playlist.smart.field'),
      ).toBeTruthy(),
    )
    expect(screen.getByText('resources.playlist.smart.addRule')).toBeTruthy()
  })

  it('stays open on the create page once the first rule produces criteria', async () => {
    // The editor writes its criteria back into the form as the user builds them.
    // "Unsupported" describes what was already saved, so it must be decided from
    // the initial value only — otherwise the builder replaces itself with the
    // read-only notice the moment a rule becomes complete.
    const { form } = renderEditor(undefined)

    await waitFor(() =>
      expect(
        screen.getByLabelText('resources.playlist.smart.field'),
      ).toBeTruthy(),
    )

    act(() => form().change('rules', { all: [{ is: { loved: true } }] }))

    expect(
      screen.queryByText('resources.playlist.smart.unsupportedRules'),
    ).toBeNull()
    expect(screen.getByLabelText('resources.playlist.smart.field')).toBeTruthy()
  })

  it('writes the stored criteria straight back when nothing is edited', async () => {
    const rules = {
      all: [{ gt: { playcount: 5 } }],
      sort: 'playcount',
      order: 'desc',
      limit: 25,
    }
    const { values } = renderEditor(rules)

    // TestContext has no translations, so the raw i18n keys are rendered.
    await waitFor(() =>
      expect(
        screen.getByLabelText('resources.playlist.smart.field'),
      ).toBeTruthy(),
    )
    expect(values().rules).toEqual(rules)
  })

  it('refuses to edit nested rules instead of flattening them', async () => {
    const { values } = renderEditor({
      all: [{ any: [{ is: { loved: true } }] }],
    })

    await waitFor(() =>
      expect(
        screen.getByText('resources.playlist.smart.unsupportedRules'),
      ).toBeTruthy(),
    )
    // The original criteria must survive untouched.
    expect(values().rules).toEqual({
      all: [{ any: [{ is: { loved: true } }] }],
    })
  })
})
