import { useSelector } from 'react-redux'

export const LIST_MODE_PAGINATED = 'paginated'
export const LIST_MODE_INFINITE = 'infinite'

export const isListMode = (value) =>
  value === LIST_MODE_PAGINATED || value === LIST_MODE_INFINITE

export const useListMode = () =>
  useSelector((state) =>
    isListMode(state.settings?.listMode)
      ? state.settings.listMode
      : LIST_MODE_PAGINATED,
  )

export const useInfiniteScrollEnabled = () =>
  useListMode() === LIST_MODE_INFINITE
