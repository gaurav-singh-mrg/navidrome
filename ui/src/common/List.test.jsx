import React from 'react'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { createStore } from 'redux'
import { describe, it, expect, vi } from 'vitest'
import { List } from './List'
import { LIST_MODE_INFINITE, LIST_MODE_PAGINATED } from './listMode'

// Only stub the heavy react-admin List controller (data fetching, router sync);
// everything else, including our own Pagination/perPageStore wiring, stays real
// so a bad import (the bug this test guards against) throws on render.
vi.mock('react-admin', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    List: ({ children, pagination }) => (
      <div data-testid="ra-list">
        {children}
        {pagination && <div data-testid="ra-pagination" />}
      </div>
    ),
  }
})

vi.mock('./InfiniteScroll', () => ({
  InfiniteScroll: ({ children }) => (
    <div data-testid="infinite-scroll">{children}</div>
  ),
}))

const renderList = (listMode, props = {}) =>
  render(
    <Provider store={createStore(() => ({ settings: { listMode } }))}>
      <List resource="song" {...props}>
        <div>list content</div>
      </List>
    </Provider>,
  )

describe('List', () => {
  it('renders without throwing and shows its children', () => {
    renderList(LIST_MODE_PAGINATED)
    expect(screen.getByTestId('ra-list')).toBeInTheDocument()
    expect(screen.getByText('list content')).toBeInTheDocument()
  })

  it('paginates by default', () => {
    renderList(LIST_MODE_INFINITE)
    expect(screen.getByTestId('ra-pagination')).toBeInTheDocument()
    expect(screen.queryByTestId('infinite-scroll')).not.toBeInTheDocument()
  })

  it('keeps paginating when the preference is off', () => {
    renderList(LIST_MODE_PAGINATED, { infinite: true })
    expect(screen.getByTestId('ra-pagination')).toBeInTheDocument()
    expect(screen.queryByTestId('infinite-scroll')).not.toBeInTheDocument()
  })

  it('drops the pagination controls when both the list and the user opt in', () => {
    renderList(LIST_MODE_INFINITE, { infinite: true })
    expect(screen.getByTestId('infinite-scroll')).toBeInTheDocument()
    expect(screen.getByText('list content')).toBeInTheDocument()
    expect(screen.queryByTestId('ra-pagination')).not.toBeInTheDocument()
  })
})
