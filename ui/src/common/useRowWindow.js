import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

// Ceiling on the rows kept in the DOM, in pages, so a long scroll can't leave thousands
// of them behind however short the rows are.
const RENDERED_PAGES = 4
// Screens worth of rows to render: one above the viewport and two below it, so neither
// direction runs out of rendered rows between frames.
const SCREENS_RENDERED = 4
const SCREENS_ABOVE = 1

const alignDown = (value, unit) => Math.floor(value / unit) * unit

/**
 * Renders only a window of the accumulated rows, replacing the rest with spacers of the
 * same height. Boundaries are kept on whole rows so a grid keeps its column alignment
 * and the spacers stay exact.
 *
 * The window is positioned from the scroll offset, which is the only thing that says
 * what should be on screen: sentinels at the edges of the rendered rows can be jumped
 * over by a fast scroll, or moved out from under by a resize, and never fire again.
 *
 * Row height is an estimate, so the window is sized generously — a screen above the
 * viewport and two below — and the spacers standing in for unrendered rows make the
 * page approximately, not exactly, as tall as the full list would be.
 *
 * @param {{count: number, pageSize: number, itemsPerRow: number}} params
 */
export const useRowWindow = ({ count, pageSize, itemsPerRow = 1 }) => {
  const wrapperRef = useRef(null)
  const contentRef = useRef(null)
  const [rowHeight, setRowHeight] = useState(0)
  // `rows` is 0 until a row has been measured; until then a single page is rendered,
  // which is what gives the measurement something to measure.
  const [{ start, rows }, setWindow] = useState({ start: 0, rows: 0 })

  const step = Math.max(itemsPerRow, alignDown(pageSize, itemsPerRow))
  const maxRendered = step * RENDERED_PAGES
  const end = Math.min(count, rows > 0 ? start + rows * itemsPerRow : step)

  // Page offset of the first row, so scroll offsets can be read as row numbers.
  const listTop = () => {
    const wrapper = wrapperRef.current
    return wrapper ? wrapper.getBoundingClientRect().top + window.scrollY : 0
  }

  // One rendered row's height, used to size the spacers and to read scroll offsets as
  // row numbers. Rows are uniform within a view, so the average over the window tracks
  // the real height even as the layout changes.
  const measure = useCallback(() => {
    const element = contentRef.current
    const rendered = end - start
    if (!element || rendered <= 0) return
    const height = element.getBoundingClientRect().height
    if (height > 0) setRowHeight(height / Math.ceil(rendered / itemsPerRow))
  }, [start, end, itemsPerRow])

  const reposition = useCallback(() => {
    if (!wrapperRef.current || rowHeight <= 0) return
    const onScreen = Math.max(1, Math.ceil(window.innerHeight / rowHeight))
    const windowRows = Math.min(
      Math.max(1, Math.floor(maxRendered / itemsPerRow)),
      onScreen * SCREENS_RENDERED,
    )
    const above = onScreen * SCREENS_ABOVE
    const firstVisible = Math.floor((window.scrollY - listTop()) / rowHeight)
    const lastRow = Math.max(0, Math.ceil(count / itemsPerRow) - windowRows)
    const row = Math.min(Math.max(0, firstVisible - above), lastRow)
    setWindow({ start: row * itemsPerRow, rows: windowRows })
  }, [rowHeight, maxRendered, itemsPerRow, count])

  useEffect(() => {
    let frame = 0
    // Flagged before the frame is asked for, not after: taking the handle as the flag
    // would latch forever if the callback ever ran before the assignment landed.
    let pending = false
    const schedule = (remeasure) => {
      if (pending) return
      pending = true
      frame = requestAnimationFrame(() => {
        pending = false
        if (remeasure) measure()
        reposition()
      })
    }
    // A resize changes how tall a row is, so the estimate has to be taken again — on
    // the next frame, once the columns have reflowed, not against the old layout.
    const onScroll = () => schedule(false)
    const onResize = () => schedule(true)
    reposition()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
    }
  }, [reposition, measure])

  // Measured once, then only when the window is resized. Re-measuring as the window
  // moves feeds the measurement its own output: rows are not all the same height — a
  // song title that wraps is taller than one that doesn't — so each move would change
  // the average, move the window again, and never settle.
  useLayoutEffect(() => {
    if (rowHeight === 0) measure()
  }, [measure, rowHeight])

  // A resize changes how tall a row is, and for a grid how many items are on one, so
  // the pixel offset the user was at now points somewhere else entirely. Hold the item
  // they were looking at instead, or a resize quietly carries them off down the library.
  const measured = useRef({ rowHeight: 0, itemsPerRow })
  useLayoutEffect(() => {
    const was = measured.current
    measured.current = { rowHeight, itemsPerRow }
    if (!was.rowHeight || !rowHeight) return
    if (was.rowHeight === rowHeight && was.itemsPerRow === itemsPerRow) return
    const top = listTop()
    const item = ((window.scrollY - top) / was.rowHeight) * was.itemsPerRow
    if (item <= 0) return
    window.scrollTo(0, Math.round(top + (item / itemsPerRow) * rowHeight))
  }, [rowHeight, itemsPerRow])

  const rowsBefore = Math.ceil(start / itemsPerRow)
  const rowsAfter = Math.ceil(Math.max(0, count - end) / itemsPerRow)

  return {
    start,
    end,
    topSpacer: rowsBefore * rowHeight,
    bottomSpacer: rowsAfter * rowHeight,
    wrapperRef,
    contentRef,
  }
}
