import { useNotify, useTranslate } from 'react-admin'
import { useDispatch } from 'react-redux'
import { FormControl, FormControlLabel, Switch } from '@material-ui/core'
import { setListMode } from '../actions'
import { LIST_MODE_INFINITE, LIST_MODE_PAGINATED, useListMode } from '../common'
import { savePreferences } from './preferences'

export const ListModeToggle = () => {
  const translate = useTranslate()
  const dispatch = useDispatch()
  const notify = useNotify()
  const listMode = useListMode()

  const toggleListMode = (event) => {
    const mode = event.target.checked ? LIST_MODE_INFINITE : LIST_MODE_PAGINATED
    dispatch(setListMode(mode))
    savePreferences({ listMode: mode }).catch((error) => {
      dispatch(setListMode(listMode))
      notify(error?.message || 'ra.notification.http_error', 'warning')
    })
  }

  return (
    <FormControl>
      <FormControlLabel
        control={
          <Switch
            id={'infiniteScroll'}
            color="primary"
            checked={listMode === LIST_MODE_INFINITE}
            onChange={toggleListMode}
          />
        }
        label={<span>{translate('menu.personal.options.infiniteScroll')}</span>}
      />
    </FormControl>
  )
}
