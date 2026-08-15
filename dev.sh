#!/bin/sh
# Start the Navidrome dev servers (Vite UI :4533, Go backend :4633) and open the UI.
#
#   ./dev.sh                     start the dev servers
#   ./dev.sh --admin <password>  also create an admin user with that password
set -e

cd "$(dirname "$0")"

# node@24 is keg-only here, so it is not on the default PATH and make's
# check_node_env would fail against /usr/local/bin/node (v22).
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"

# ponytail: assumes the default DataFolder ("."). Read it from navidrome.toml if
# you ever start using one.
DB=navidrome.db

case "$1" in
--admin)
  [ -n "$2" ] || {
    echo "usage: $0 --admin <password>" >&2
    exit 1
  }
  export ND_DEVAUTOCREATEADMINPASSWORD="$2"
  # The auto-create only runs when the InitialSetup property is absent, so a DB
  # that has already booted once would silently ignore it. Dropping that one row
  # re-triggers setup without touching users, playlists or scanned media.
  if [ -f "$DB" ]; then
    sqlite3 "$DB" "delete from property where id='InitialSetup';"
  fi
  echo "Creating admin user 'admin' with the given password."
  echo "(No-op if 'admin' already exists — this does not reset an existing password.)"
  ;;
-h | --help)
  sed -n '2,5p' "$0"
  exit 0
  ;;
esac

# Wait for the *backend*, not Vite. Vite listens within seconds, but the Go server
# takes ~40s to compile on a cold start and the UI is useless until its API proxy
# answers. ponytail: 3-minute ceiling so a failed build can't leave this spinning.
(
  i=0
  until nc -z localhost 4633 2>/dev/null || [ $i -ge 180 ]; do
    sleep 1
    i=$((i + 1))
  done
  [ $i -lt 180 ] && open http://localhost:4533
) &

echo "Starting dev servers... the browser will open when the backend is ready."
echo "Press Ctrl-C to stop (or run 'make stop' from another terminal)."

exec make dev
