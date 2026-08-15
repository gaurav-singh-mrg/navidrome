package nativeapi

import (
	"encoding/json"
	"net/http"

	"github.com/navidrome/navidrome/log"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/model/request"
)

// UI preferences are stored as a single JSON blob per user, so adding one means adding a
// field to preferences below and nothing else.
const uiPreferencesKey = "uiPreferences"

// The blob is small by design: it is a place for UI settings, not general user storage.
const maxPreferencesBody = 4 << 10

const (
	listModePaginated = "paginated"
	listModeInfinite  = "infinite"
)

type preferences struct {
	ListMode string `json:"listMode"`
}

func defaultPreferences() preferences {
	return preferences{ListMode: listModePaginated}
}

// sanitize keeps only values this server knows, so a crafted request can neither store
// junk under the user's name nor feed the UI a mode it cannot render.
func (p preferences) sanitize() preferences {
	out := defaultPreferences()
	if p.ListMode == listModeInfinite || p.ListMode == listModePaginated {
		out.ListMode = p.ListMode
	}
	return out
}

func loadPreferences(r *http.Request, ds model.DataStore, userID string) preferences {
	stored, err := ds.UserProps(r.Context()).DefaultGet(userID, uiPreferencesKey, "")
	if err != nil {
		log.Error(r, "Error loading UI preferences", "userId", userID, err)
		return defaultPreferences()
	}
	if stored == "" {
		return defaultPreferences()
	}
	var prefs preferences
	if err := json.Unmarshal([]byte(stored), &prefs); err != nil {
		log.Warn(r, "Discarding unreadable UI preferences", "userId", userID, err)
		return defaultPreferences()
	}
	return prefs.sanitize()
}

func writePreferences(w http.ResponseWriter, r *http.Request, prefs preferences) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(prefs); err != nil {
		log.Error(r, "Error writing UI preferences", err)
	}
}

func getPreferences(ds model.DataStore) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, _ := request.UserFrom(r.Context())
		writePreferences(w, r, loadPreferences(r, ds, user.ID))
	}
}

func setPreferences(ds model.DataStore) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, _ := request.UserFrom(r.Context())

		var payload preferences
		body := http.MaxBytesReader(w, r.Body, maxPreferencesBody)
		if err := json.NewDecoder(body).Decode(&payload); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		prefs := payload.sanitize()

		value, err := json.Marshal(prefs)
		if err != nil {
			log.Error(r, "Error encoding UI preferences", err)
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if err := ds.UserProps(r.Context()).Put(user.ID, uiPreferencesKey, string(value)); err != nil {
			log.Error(r, "Error saving UI preferences", "userId", user.ID, err)
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writePreferences(w, r, prefs)
	}
}
