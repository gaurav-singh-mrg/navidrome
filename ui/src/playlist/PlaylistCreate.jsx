import React from 'react'
import { useLocation } from 'react-router-dom'
import {
  Create,
  SimpleForm,
  TextInput,
  BooleanInput,
  required,
  useTranslate,
  useRefresh,
  useNotify,
  useRedirect,
} from 'react-admin'
import { Title } from '../common'
import SmartPlaylistEditor from './SmartPlaylistEditor'
import { SMART_PLAYLIST_PATH } from './SmartPlaylistList'

const PlaylistCreate = (props) => {
  const { basePath } = props
  const refresh = useRefresh()
  const notify = useNotify()
  const redirect = useRedirect()
  const translate = useTranslate()
  const { search } = useLocation()
  const isSmart = new URLSearchParams(search).get('smart') === 'true'
  const resourceName = translate(
    isSmart ? 'resources.playlist.smart.name' : 'resources.playlist.name',
    { smart_count: 1 },
  )
  const title = translate('ra.page.create', {
    name: `${resourceName}`,
  })

  const onSuccess = () => {
    notify('ra.notification.created', 'info', { smart_count: 1 })
    redirect('list', isSmart ? SMART_PLAYLIST_PATH : basePath)
    refresh()
  }

  return (
    <Create title={<Title subTitle={title} />} {...props} onSuccess={onSuccess}>
      <SimpleForm redirect="list" variant={'outlined'}>
        <TextInput source="name" validate={required()} />
        <TextInput multiline source="comment" />
        <BooleanInput source="public" initialValue={true} />
        {isSmart && <SmartPlaylistEditor source="rules" />}
      </SimpleForm>
    </Create>
  )
}

export default PlaylistCreate
