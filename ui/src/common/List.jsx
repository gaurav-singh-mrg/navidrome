import React from 'react'
import { List as RAList } from 'react-admin'
import config from '../config'
import { Pagination } from './Pagination'
import { defaultRowsPerPageOptions, getStoredPerPage } from './perPageStore'
import { InfiniteScroll } from './InfiniteScroll'
import { useInfiniteScrollEnabled } from './listMode'
import { Title } from './index'

// Infinite scroll fetches a page per screenful, so a small page means a request every
// few rows. Only the batch size grows; the stored rows-per-page is left alone.
const MIN_INFINITE_PAGE_SIZE = 50

export const List = ({
  infinite = false,
  itemsPerRow,
  children,
  perPage,
  pagination,
  ...props
}) => {
  const { resource } = props
  const infiniteEnabled = useInfiniteScrollEnabled() && infinite
  const pageSize =
    perPage ?? getStoredPerPage(resource, defaultRowsPerPageOptions)

  return (
    <RAList
      title={
        <Title
          subTitle={`resources.${resource}.name`}
          args={{ smart_count: 2 }}
        />
      }
      debounce={config.uiSearchDebounceMs}
      {...props}
      perPage={
        infiniteEnabled ? Math.max(pageSize, MIN_INFINITE_PAGE_SIZE) : pageSize
      }
      pagination={infiniteEnabled ? null : (pagination ?? <Pagination />)}
    >
      {infiniteEnabled ? (
        <InfiniteScroll itemsPerRow={itemsPerRow}>{children}</InfiniteScroll>
      ) : (
        children
      )}
    </RAList>
  )
}
