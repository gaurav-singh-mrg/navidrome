import React from 'react'
import { render, screen, act, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createStore } from 'redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useInfiniteList, withIds } from './useInfiniteList'

let listContext
const getList = vi.fn()

vi.mock('react-admin', () => ({
  useListContext: () => listContext,
  useDataProvider: () => ({ getList }),
  useNotify: () => vi.fn(),
  useVersion: () => 1,
}))

const records = (from, count) =>
  Array.from({ length: count }, (_, i) => ({ id: `id${from + i}` }))

const Harness = () => {
  const { ids, hasMore, loadMore } = useInfiniteList()
  return (
    <>
      <span data-testid="ids">{ids.join(',')}</span>
      <span data-testid="hasMore">{String(hasMore)}</span>
      <button onClick={loadMore}>more</button>
    </>
  )
}

// Pages loaded per route survive unmount by design, so each test gets its own route.
let route = 0
const tree = (path) => (
  <Provider store={createStore(() => ({ admin: { resources: {} } }))}>
    <MemoryRouter initialEntries={[path]}>
      <Harness />
    </MemoryRouter>
  </Provider>
)

const renderHarness = () => {
  const path = `/list${++route}`
  const { rerender } = render(tree(path))
  return { rerender: () => rerender(tree(path)) }
}

describe('withIds', () => {
  it('places ids at their absolute position, whatever order pages arrive in', () => {
    expect(withIds(withIds([], 2, ['c']), 0, ['a', 'b'])).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('leaves the slots it was given untouched', () => {
    const slots = ['a']
    expect(withIds(slots, 1, ['b'])).toEqual(['a', 'b'])
    expect(slots).toEqual(['a'])
  })
})

describe('useInfiniteList', () => {
  beforeEach(() => {
    getList.mockReset()
    getList.mockResolvedValue({ data: records(2, 2), total: 4 })
    listContext = {
      resource: 'song',
      ids: ['id0', 'id1'],
      total: 4,
      loaded: true,
      perPage: 2,
      currentSort: { field: 'title', order: 'ASC' },
      filterValues: { title: 'a' },
      filter: { missing: false },
    }
  })

  it('starts from the page react-admin already fetched', () => {
    renderHarness()
    expect(screen.getByTestId('ids')).toHaveTextContent('id0,id1')
    expect(screen.getByTestId('hasMore')).toHaveTextContent('true')
  })

  it('appends the next page, merging both filters like the list controller does', async () => {
    renderHarness()

    await act(async () => screen.getByText('more').click())

    expect(getList).toHaveBeenCalledWith('song', {
      pagination: { page: 2, perPage: 2 },
      sort: { field: 'title', order: 'ASC' },
      filter: { title: 'a', missing: false },
    })
    await waitFor(() =>
      expect(screen.getByTestId('ids')).toHaveTextContent('id0,id1,id2,id3'),
    )
    expect(screen.getByTestId('hasMore')).toHaveTextContent('false')
  })

  it('lines the next page up with the batch when page 1 was a different size', async () => {
    // react-admin fetches page 1 at the stored rows-per-page, then infinite scroll
    // raises the batch size, so what is loaded is not a whole batch.
    listContext = { ...listContext, ids: ['id0'], perPage: 2 }
    getList.mockResolvedValue({ data: records(0, 2), total: 4 })
    renderHarness()

    await act(async () => screen.getByText('more').click())

    // Asking for rows 1-3 would shift every later page by one: pages are whole.
    expect(getList).toHaveBeenCalledWith(
      'song',
      expect.objectContaining({ pagination: { page: 1, perPage: 2 } }),
    )
    // Exactly these rows: writing the page at the wrong offset duplicates and shifts.
    await waitFor(() =>
      expect(screen.getByTestId('ids').textContent).toBe('id0,id1'),
    )
  })

  it('stops at the end of the list', async () => {
    listContext = { ...listContext, total: 2 }
    renderHarness()

    await act(async () => screen.getByText('more').click())

    expect(getList).not.toHaveBeenCalled()
  })

  it('drops what it accumulated when the query changes', async () => {
    const { rerender } = renderHarness()
    await act(async () => screen.getByText('more').click())
    await waitFor(() =>
      expect(screen.getByTestId('ids')).toHaveTextContent('id0,id1,id2,id3'),
    )

    listContext = {
      ...listContext,
      ids: ['id9'],
      currentSort: { field: 'title', order: 'DESC' },
    }
    rerender()

    await waitFor(() =>
      expect(screen.getByTestId('ids')).toHaveTextContent('id9'),
    )
  })
})
