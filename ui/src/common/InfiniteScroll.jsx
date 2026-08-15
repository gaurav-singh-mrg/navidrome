import React, {
  Children,
  cloneElement,
  useEffect,
  useMemo,
  useRef,
} from 'react'
import PropTypes from 'prop-types'
import { ListContextProvider, useListContext } from 'react-admin'
import { LinearProgress } from '@material-ui/core'
import { makeStyles } from '@material-ui/core/styles'
import { useInfiniteList } from './useInfiniteList'
import { useRowWindow } from './useRowWindow'
import { useScrollRestoration } from './useScrollRestoration'

const LOOKAHEAD_PAGES = 2

const useStyles = makeStyles({
  root: {
    // Scroll anchoring would compensate for the pruned rows on top of the spacer that
    // already replaces their height, moving the page out from under the user.
    overflowAnchor: 'none',
  },
})

/**
 * Replaces the pagination controls with a list that keeps growing as the user scrolls.
 *
 * Rows far from the viewport are dropped from the DOM and replaced by a spacer of the
 * same height, so scrolling a large library doesn't leave thousands of rows behind. The
 * rows themselves are kept, so scrolling back up costs no request.
 *
 * @param {{itemsPerRow?: number}} props - `itemsPerRow` is the column count of a grid
 *   view, so the window can be cut on whole rows. Table views leave it at 1.
 */
export const InfiniteScroll = ({ children, itemsPerRow = 1, ...rest }) => {
  const classes = useStyles()
  const listContext = useListContext()
  const { ids, data, hasMore, loadingMore, restored, loadMore } =
    useInfiniteList()
  const { perPage } = listContext
  const { start, end, topSpacer, bottomSpacer, wrapperRef, contentRef } =
    useRowWindow({ count: ids.length, pageSize: perPage, itemsPerRow })

  // Stay this far ahead of what is on screen. Waiting for the user to reach the bottom
  // leaves less than a screen of runway, which a flick of the wheel outruns every time.
  // One page per pass, so the buffer refills back-to-back instead of waiting for the
  // window to move — but never while a back navigation is still rebuilding its pages,
  // since that one request is already fetching these rows.
  useEffect(() => {
    if (restored && hasMore && ids.length - end < perPage * LOOKAHEAD_PAGES) {
      loadMore()
    }
  }, [restored, hasMore, ids.length, end, perPage, loadMore])

  // Only once the rows a back navigation asked for are in: restoring into a short page
  // leaves the browser clamped at the top.
  useScrollRestoration(restored && ids.length > 0)

  const visibleIds = useMemo(() => ids.slice(start, end), [ids, start, end])
  const context = useMemo(
    () => ({ ...listContext, ids: visibleIds, data }),
    [listContext, visibleIds, data],
  )

  return (
    <ListContextProvider value={context}>
      <div className={classes.root} ref={wrapperRef}>
        <div style={{ height: topSpacer }} aria-hidden="true" />
        <div ref={contentRef}>
          {cloneElement(Children.only(children), {
            ...rest,
            ids: visibleIds,
            data,
          })}
        </div>
        <div style={{ height: bottomSpacer }} aria-hidden="true" />
        {loadingMore && <LinearProgress />}
      </div>
    </ListContextProvider>
  )
}

InfiniteScroll.propTypes = {
  children: PropTypes.element.isRequired,
  itemsPerRow: PropTypes.number,
}
