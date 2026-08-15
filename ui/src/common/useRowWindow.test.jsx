import React from 'react'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRowWindow } from './useRowWindow'

const PAGE_SIZE = 10
// useRowWindow keeps 4 pages in the DOM.
const RENDERED = PAGE_SIZE * 4
const VIEWPORT = 400

let rowHeight = 20
let scrollY = 0
// Items per row, so the stubbed content height counts rows and not items.
let cols = 1

// The list starts at the top of the page, so a wrapper reports -scrollY as its top.
const layout = () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function () {
      if (this.dataset?.testid === 'content') {
        return {
          top: -scrollY,
          height: Math.ceil(this.childElementCount / cols) * rowHeight,
        }
      }
      return { top: -scrollY, height: 0 }
    },
  )
}

const scrollTo = (y) => {
  scrollY = y
  window.scrollY = y
  act(() => {
    fireEvent.scroll(window)
  })
}

const Harness = ({ count, itemsPerRow = 1 }) => {
  const { start, end, topSpacer, bottomSpacer, wrapperRef, contentRef } =
    useRowWindow({ count, pageSize: PAGE_SIZE, itemsPerRow })
  return (
    <div ref={wrapperRef}>
      <div style={{ height: topSpacer }} />
      <div data-testid="content" ref={contentRef}>
        {Array.from({ length: end - start }).map((_, i) => (
          <div key={i} />
        ))}
      </div>
      <div style={{ height: bottomSpacer }} />
      <span data-testid="range">{`${start}-${end}`}</span>
      <span data-testid="spacers">{`${topSpacer}/${bottomSpacer}`}</span>
    </div>
  )
}

const range = () =>
  screen.getByTestId('range').textContent.split('-').map(Number)

// The rows under the viewport at the current offset, in item indexes.
const onScreen = (itemsPerRow = 1) => {
  const first = Math.floor(scrollY / rowHeight) * itemsPerRow
  const last =
    Math.ceil((scrollY + VIEWPORT) / rowHeight) * itemsPerRow + itemsPerRow - 1
  return [first, last]
}

describe('useRowWindow', () => {
  beforeEach(() => {
    rowHeight = 20
    scrollY = 0
    cols = 1
    window.innerHeight = VIEWPORT
    window.scrollY = 0
    window.scrollTo = (_, y) => {
      scrollY = Math.round(y)
      window.scrollY = scrollY
    }
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      cb()
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    layout()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('renders the first page without waiting to be asked', () => {
    render(<Harness count={500} />)
    expect(range()).toEqual([0, RENDERED])
  })

  it('follows a jump to rows far down the list', () => {
    render(<Harness count={500} />)

    // Land where nothing is rendered — a flick to the end, or a restored offset.
    scrollTo(6000)

    const [start, end] = range()
    const [first, last] = onScreen()
    expect(start).toBeLessThanOrEqual(first)
    expect(end).toBeGreaterThanOrEqual(last)
  })

  it('keeps the window over the viewport when scrolling back up', () => {
    render(<Harness count={500} />)
    scrollTo(6000)

    scrollTo(1000)

    const [start, end] = range()
    const [first, last] = onScreen()
    expect(start).toBeLessThanOrEqual(first)
    expect(end).toBeGreaterThanOrEqual(last)
  })

  it('keeps the DOM bounded however far it is scrolled', () => {
    render(<Harness count={500} />)

    scrollTo(6000)

    const [start, end] = range()
    expect(end - start).toBeLessThanOrEqual(RENDERED)
    expect(start).toBeGreaterThan(0)
  })

  it('stands a spacer in for the rows it is not rendering', () => {
    render(<Harness count={500} />)

    scrollTo(6000)

    const [start, end] = range()
    const [top, bottom] = screen
      .getByTestId('spacers')
      .textContent.split('/')
      .map(Number)
    expect(top).toBe(start * rowHeight)
    expect(bottom).toBe((500 - end) * rowHeight)
  })

  it('holds the row the user is looking at when a resize changes its height', () => {
    render(<Harness count={500} />)
    scrollTo(6000)
    const rowBefore = Math.floor(scrollY / rowHeight)

    // A narrower window makes each row taller, moving every row down the page.
    rowHeight = 30
    act(() => {
      fireEvent(window, new Event('resize'))
    })

    // Same row, at its new offset — not the same pixel offset, which is now a
    // different part of the library.
    expect(Math.floor(scrollY / rowHeight)).toBe(rowBefore)
    const [start, end] = range()
    const [first, last] = onScreen()
    expect(start).toBeLessThanOrEqual(first)
    expect(end).toBeGreaterThanOrEqual(last)
  })

  it('holds the same item when a resize reflows a grid into fewer columns', () => {
    cols = 6
    const { rerender } = render(<Harness count={500} itemsPerRow={6} />)
    scrollTo(6000)
    const item = Math.floor(scrollY / rowHeight) * 6

    // Narrower: 6 columns become 4, so the same item now sits further down the page.
    rowHeight = 30
    cols = 4
    rerender(<Harness count={500} itemsPerRow={4} />)
    act(() => {
      fireEvent(window, new Event('resize'))
    })

    expect(Math.floor(scrollY / rowHeight) * 4).toBe(item)
  })

  it('cuts the window on whole rows so a grid keeps its columns', () => {
    const itemsPerRow = 7
    cols = itemsPerRow
    render(<Harness count={500} itemsPerRow={itemsPerRow} />)

    scrollTo(6000)

    const [start] = range()
    expect(start % itemsPerRow).toBe(0)
  })
})
