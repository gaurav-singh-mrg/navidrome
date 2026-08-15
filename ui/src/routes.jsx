import React from 'react'
import { Route } from 'react-router-dom'
import Personal from './personal/Personal'
import SmartPlaylistList, {
  SMART_PLAYLIST_PATH,
} from './playlist/SmartPlaylistList'

const routes = [
  <Route exact path="/personal" render={() => <Personal />} key={'personal'} />,
  <Route
    exact
    path={SMART_PLAYLIST_PATH}
    render={() => <SmartPlaylistList />}
    key={'smartplaylist'}
  />,
]

export default routes
