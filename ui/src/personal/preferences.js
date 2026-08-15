import { useEffect } from 'react'
import { useDispatch } from 'react-redux'
import { httpClient } from '../dataProvider'
import { REST_URL } from '../consts'
import { setListMode } from '../actions'

const url = `${REST_URL}/preferences`

// Preferences the server keeps for the logged-in user, so they follow them across
// devices. They are mirrored into redux (and its localStorage snapshot) so a reload
// renders with the last known value instead of flashing the default first.
export const fetchPreferences = () => httpClient(url).then(({ json }) => json)

export const savePreferences = (preferences) =>
  httpClient(url, {
    method: 'PUT',
    body: JSON.stringify(preferences),
  }).then(({ json }) => json)

export const usePreferencesSync = () => {
  const dispatch = useDispatch()

  useEffect(() => {
    let cancelled = false
    fetchPreferences()
      .then(({ listMode }) => {
        if (!cancelled) dispatch(setListMode(listMode))
      })
      .catch(() => {
        // An older server, or an offline start: the stored value stays in effect.
      })
    return () => {
      cancelled = true
    }
  }, [dispatch])
}
