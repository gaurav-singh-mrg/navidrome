import React from 'react'
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createStore } from 'redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InfiniteScroll } from './InfiniteScroll'

const PER_PAGE = 10
const TOTAL = 200

const ROW_HEIGHT = 20
const VIEWPORT = 400

let listContext
let scrollY = 0
const getList = vi.fn()

vi.mock('react-admin', () => ({
  useListContext: () => listContext,
  useDataProvider: () => ({ getList }),
  useNotify: () => vi.fn(),
  useVersion: () => 1,
  ListContextProvider: ({ children }) => children,
}))

// jsdom has no layout, so rows are given a height for the window to measure.
const layout = () =>
  vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function () {
      const rows = this.querySelectorAll('li').length
      return { top: -scrollY, height: rows * ROW_HEIGHT }
    })

const scrollTo = (y) => {
  scrollY = y
  window.scrollY = y
  act(() => {
    fireEvent.scroll(window)
  })
}

const page = (index) =>
  Array.from({ length: PER_PAGE }, (_, i) => ({
    id: `id${index * PER_PAGE + i}`,
  }))

const Rows = ({ ids = [], data = {} }) => (
  <ul>
    {ids.map((id) => (
      <li key={id}>{data[id] ? id : `${id} (no record)`}</li>
    ))}
  </ul>
)

// Pages loaded per route survive unmount by design, so each test gets its own route.
let route = 0
const renderList = (path = `/songs${++route}`) =>
  render(
    <Provider store={createStore(() => ({ admin: { resources: {} } }))}>
      <MemoryRouter initialEntries={[path]}>
        <InfiniteScroll>
          <Rows />
        </InfiniteScroll>
      </MemoryRouter>
    </Provider>,
  )

describe('InfiniteScroll', () => {
  beforeEach(() => {
    scrollY = 0
    window.scrollY = 0
    window.innerHeight = VIEWPORT
    // jsdom has no layout, so scroll restoration has nothing to restore into.
    vi.stubGlobal('scrollTo', () => {})
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      cb()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    layout()
    getList.mockReset()
    // However many rows were asked for, from wherever they were asked for.
    getList.mockImplementation((resource, { pagination }) => {
      const from = (pagination.page - 1) * pagination.perPage
      return Promise.resolve({
        data: Array.from({ length: pagination.perPage }, (_, i) => ({
          id: `id${from + i}`,
        })),
        total: TOTAL,
      })
    })
    listContext = {
      resource: 'song',
      ids: page(0).map((r) => r.id),
      data: Object.fromEntries(page(0).map((r) => [r.id, r])),
      total: TOTAL,
      loaded: true,
      perPage: PER_PAGE,
      currentSort: { field: 'title', order: 'ASC' },
      filterValues: {},
      filter: {},
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('hands its child the rows react-admin loaded', () => {
    renderList()
    expect(screen.getAllByRole('listitem')).toHaveLength(PER_PAGE)
    expect(screen.getByText('id0')).toBeInTheDocument()
  })

  it('follows a jump past everything it had rendered', async () => {
    const { container } = renderList()
    await waitFor(() => expect(getList).toHaveBeenCalled())

    // The fault this guards: a flick to the end used to land in the spacer with the
    // rows left behind, and nothing brought them back until the user scrolled up.
    scrollTo(1200)

    await waitFor(() => {
      const rows = screen.getAllByRole('listitem')
      expect(rows.length).toBeGreaterThan(0)
      expect(rows[0].textContent).not.toBe('id0')
    })
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument()
  })

  it('keeps the rows it renders bounded however far it is scrolled', async () => {
    renderList()
    await waitFor(() => expect(getList).toHaveBeenCalled())

    for (const y of [400, 1200, 2400, 3600]) {
      scrollTo(y)
      await waitFor(() => expect(getList).toHaveBeenCalled())
    }

    expect(screen.getAllByRole('listitem').length).toBeLessThanOrEqual(
      PER_PAGE * 4,
    )
  })

  it('keeps a page loaded ahead of the rows it renders', async () => {
    renderList()

    // Nobody scrolled: the next page is fetched because the loaded rows ran out ahead
    // of the window, not because the user reached the bottom of them.
    await waitFor(() => expect(getList).toHaveBeenCalledTimes(1))
    expect(getList).toHaveBeenCalledWith(
      'song',
      expect.objectContaining({ pagination: { page: 2, perPage: PER_PAGE } }),
    )
  })

  it('renders rows the moment they are scrolled to, having fetched them ahead', async () => {
    renderList()
    await waitFor(() =>
      expect(getList.mock.calls.length).toBeGreaterThanOrEqual(2),
    )

    scrollTo(600)

    // Asserted with no await after the scroll: the rows were already in hand, and they
    // carry the records it fetched itself — react-admin's store never saw them.
    expect(screen.getByText('id30')).toBeInTheDocument()
  })

  it('rebuilds what the user had scrolled through when they come back', async () => {
    // A three page list, so what gets loaded before leaving is not a moving target.
    const pages = 3
    listContext = { ...listContext, total: PER_PAGE * pages }
    const path = `/songs${++route}`
    const { unmount } = renderList(path)
    await waitFor(() => expect(getList).toHaveBeenCalledTimes(pages - 1))
    unmount()
    getList.mockClear()

    renderList(path)

    // One request covering every page that had been loaded, not one per page — and the
    // lookahead stays out of the way until it lands.
    await waitFor(() => expect(getList).toHaveBeenCalledTimes(1))
    expect(getList).toHaveBeenCalledWith(
      'song',
      expect.objectContaining({
        pagination: { page: 1, perPage: PER_PAGE * pages },
      }),
    )
  })

  it('renders the rows it rebuilt, so the page is tall enough to scroll back to', async () => {
    const pages = 3
    listContext = { ...listContext, total: PER_PAGE * pages }
    const path = `/songs${++route}`
    const { unmount } = renderList(path)
    await waitFor(() => expect(getList).toHaveBeenCalledTimes(pages - 1))
    unmount()

    renderList(path)

    // Restoring rows the window never opens over leaves a short page, and the browser
    // clamps the scroll offset the user came back for.
    await waitFor(() =>
      expect(screen.getAllByRole('listitem')).toHaveLength(PER_PAGE * pages),
    )
  })
})
