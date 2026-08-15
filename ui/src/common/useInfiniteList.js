import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  useDataProvider,
  useListContext,
  useNotify,
  useVersion,
} from 'react-admin'
import { useSelector } from 'react-redux'
import { useHistory, useLocation } from 'react-router-dom'

// Coming back to a list rebuilds the rows the user had scrolled through, in a single
// request, up to this many pages. Past that the fetch costs more than the convenience.
export const MAX_RESTORED_PAGES = 10

// How many pages each route had loaded. Keyed on the route and bounded the same way as
// useScrollRestoration's positions, so the two agree on what "the same list" means.
const pagesByRoute = new Map()
const MAX_ENTRIES = 50

const rememberPages = (key, pages) => {
  pagesByRoute.delete(key)
  pagesByRoute.set(key, pages)
  if (pagesByRoute.size > MAX_ENTRIES) {
    pagesByRoute.delete(pagesByRoute.keys().next().value)
  }
}

export const pagesToRestore = (key) =>
  Math.min(pagesByRoute.get(key) || 1, MAX_RESTORED_PAGES)

// Ids land at their absolute position, so pages that arrive out of order still line up.
export const withIds = (slots, offset, ids) => {
  const next = [...slots]
  ids.forEach((id, i) => {
    next[offset + i] = id
  })
  return next
}

const byId = (records) =>
  Object.fromEntries(records.map((record) => [record.id, record]))

/**
 * Accumulates every page the user has scrolled through into a single list.
 *
 * react-admin owns page 1 (and the URL): its `setPage` pushes a history entry, which
 * would turn the back button into a page-by-page rewind, so the following pages are
 * fetched here instead and merged onto page 1.
 *
 * @returns {{ids: string[], data: object, hasMore: boolean, loadingMore: boolean,
 *   restored: boolean, loadMore: () => void}}
 */
export const useInfiniteList = () => {
  const {
    resource,
    ids: pageIds,
    data: pageData,
    total,
    loaded,
    perPage,
    currentSort,
    filterValues,
    filter,
  } = useListContext()
  const version = useVersion()
  const dataProvider = useDataProvider()
  const notify = useNotify()
  const history = useHistory()
  const { pathname, search } = useLocation()
  const routeKey = pathname + search

  // Anything that changes what page 1 contains invalidates every page after it.
  const queryKey = JSON.stringify([
    resource,
    currentSort,
    filterValues,
    filter,
    perPage,
    version,
  ])

  const slots = useRef([])
  const cache = useRef({})
  const inFlight = useRef(new Set())
  // Offsets whose fetch failed, so a sentinel that stays on screen can't hammer a
  // failing server. Cleared with the rest of the state when the query changes.
  const failed = useRef(new Set())
  const currentKey = useRef(queryKey)
  const restoreStarted = useRef(false)

  const [ids, setIds] = useState([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [restored, setRestored] = useState(
    () => history.action !== 'POP' || pagesToRestore(routeKey) <= 1,
  )

  const publish = useCallback((next) => {
    slots.current = next
    setIds(next.filter(Boolean))
  }, [])

  // Pages are whole: the server hands back rows [(page-1)*size, page*size), so the
  // offset has to come from the page that was asked for. Deriving the page from an
  // arbitrary offset instead would file the answer to one question under another.
  const fetchPage = useCallback(
    async (page, size) => {
      const offset = (page - 1) * size
      if (inFlight.current.has(offset) || failed.current.has(offset)) return
      inFlight.current.add(offset)
      setLoadingMore(true)
      try {
        const { data: records } = await dataProvider.getList(resource, {
          pagination: { page, perPage: size },
          sort: currentSort,
          // Same precedence as useListController: the permanent filter wins.
          filter: { ...filterValues, ...filter },
        })
        // The query changed while this was in flight, so these rows belong to a list
        // that is no longer on screen.
        if (currentKey.current !== queryKey) return
        cache.current = { ...cache.current, ...byId(records) }
        const next = withIds(
          slots.current,
          offset,
          records.map((record) => record.id),
        )
        publish(next)
        rememberPages(routeKey, Math.ceil(next.length / perPage))
      } catch (error) {
        failed.current.add(offset)
        notify(error?.message || 'ra.notification.http_error', 'warning')
      } finally {
        inFlight.current.delete(offset)
        setLoadingMore(inFlight.current.size > 0)
      }
    },
    [
      dataProvider,
      resource,
      currentSort,
      filterValues,
      filter,
      perPage,
      queryKey,
      routeKey,
      notify,
      publish,
    ],
  )

  // Reset before the merge below runs, so rows from the previous query never mix in.
  // Both effects fire on the same commit when the query changes, in declaration order.
  useEffect(() => {
    currentKey.current = queryKey
    slots.current = []
    cache.current = {}
    inFlight.current = new Set()
    failed.current = new Set()
    setIds([])
  }, [queryKey])

  useEffect(() => {
    if (!loaded || !pageIds?.length) return
    publish(withIds(slots.current, 0, pageIds))
  }, [pageIds, loaded, queryKey, publish])

  // A back navigation lands on a list the user had already scrolled: rebuild those
  // pages in one request so the page is tall enough for useScrollRestoration.
  useEffect(() => {
    const pages = pagesToRestore(routeKey)
    if (history.action !== 'POP' || pages <= 1 || restoreStarted.current) return
    restoreStarted.current = true
    fetchPage(1, pages * perPage).finally(() => setRestored(true))
    // Restoring is a mount-time concern: later query changes are the user's doing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadMore = useCallback(() => {
    const loaded = slots.current.length
    if (!total || loaded >= total) return
    fetchPage(Math.floor(loaded / perPage) + 1, perPage)
  }, [fetchPage, perPage, total])

  // Records live in react-admin's store while it holds them (so an edit elsewhere shows
  // up here), and in our own cache once it evicts them or for pages it never fetched.
  const storeData = useSelector(
    (state) => state.admin.resources[resource]?.data,
  )
  const data = useMemo(
    () =>
      Object.fromEntries(
        ids.map((id) => [
          id,
          storeData?.[id] ?? pageData?.[id] ?? cache.current[id],
        ]),
      ),
    [ids, storeData, pageData],
  )

  return {
    ids,
    data,
    hasMore: !!total && ids.length < total,
    loadingMore,
    restored,
    loadMore,
  }
}
