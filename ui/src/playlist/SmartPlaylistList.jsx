import React, { cloneElement } from 'react'
import { Link } from 'react-router-dom'
import {
  Button,
  TopToolbar,
  sanitizeListRestProps,
  useTranslate,
} from 'react-admin'
import { Typography, useMediaQuery } from '@material-ui/core'
import AddIcon from '@material-ui/icons/Add'
import { ToggleFieldsMenu, Title } from '../common'
import PlaylistList from './PlaylistList'

export const SMART_PLAYLIST_PATH = '/smartplaylist'

const CREATE_SMART_PLAYLIST = '/playlist/create?smart=true'

// react-admin's own CreateButton builds its target from basePath, which would
// drop the ?smart=true and open the regular playlist form. Both the toolbar and
// the empty state need this explicit link instead.
const CreateSmartPlaylistButton = (props) => (
  <Button
    component={Link}
    to={CREATE_SMART_PLAYLIST}
    label="ra.action.create"
    {...props}
  >
    <AddIcon />
  </Button>
)

const SmartPlaylistListActions = ({ className, ...rest }) => {
  const isNotSmall = useMediaQuery((theme) => theme.breakpoints.up('sm'))

  return (
    <TopToolbar className={className} {...sanitizeListRestProps(rest)}>
      {rest.filters && cloneElement(rest.filters, { context: 'button' })}
      <CreateSmartPlaylistButton />
      {isNotSmall && <ToggleFieldsMenu resource="playlist" />}
    </TopToolbar>
  )
}

const SmartPlaylistEmpty = () => {
  const translate = useTranslate()

  return (
    <div style={{ textAlign: 'center', margin: '2em' }}>
      <Typography variant="h6" paragraph>
        {translate('resources.playlist.smart.empty')}
      </Typography>
      <CreateSmartPlaylistButton variant="contained" />
    </div>
  )
}

// Smart playlists are regular playlists that carry `rules`, so this is the
// playlist list narrowed by the server-side `smart` filter rather than a
// separate resource.
const SmartPlaylistList = (props) => {
  const translate = useTranslate()

  return (
    <PlaylistList
      {...props}
      resource="playlist"
      basePath="/playlist"
      hasCreate
      hasEdit
      hasShow
      hasList
      title={
        <Title
          subTitle={translate('resources.playlist.smart.name', {
            smart_count: 2,
          })}
        />
      }
      filter={{ smart: true }}
      actions={<SmartPlaylistListActions />}
      empty={<SmartPlaylistEmpty />}
    />
  )
}

export default SmartPlaylistList
