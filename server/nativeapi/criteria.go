package nativeapi

import (
	"encoding/json"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"
	"github.com/navidrome/navidrome/log"
	"github.com/navidrome/navidrome/model/criteria"
)

type criteriaField struct {
	Name string             `json:"name"`
	Type criteria.FieldType `json:"type"`
	// SupportsMissing tells the client whether it can offer isMissing/isPresent.
	SupportsMissing bool `json:"supportsMissing"`
}

func (api *Router) addCriteriaRoute(r chi.Router) {
	r.Get("/criteria/fields", getCriteriaFields)
}

// getCriteriaFields lists the fields available to the smart playlist rule editor.
// The list is runtime-dependent — criteria.AddRoles injects the configured artist
// roles and criteria.AddTagNames the tags from mappings.yaml — so a client can't
// hardcode it without silently missing the user's own tags.
func getCriteriaFields(w http.ResponseWriter, _ *http.Request) {
	names := criteria.AllFieldNames()
	slices.Sort(names)

	fields := make([]criteriaField, 0, len(names))
	for _, name := range names {
		info, ok := criteria.LookupField(name)
		// Aliases are backward-compat duplicates and `random` is a sort-only
		// pseudo-field; neither belongs in a rule dropdown.
		if !ok || info.Alias != "" || name == "random" {
			continue
		}
		fields = append(fields, criteriaField{
			Name:            name,
			Type:            info.Type(),
			SupportsMissing: info.SupportsMissing(),
		})
	}

	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(fields); err != nil {
		log.Error(w, "Error encoding criteria fields response", err)
		http.Error(w, "Internal server error", http.StatusInternalServerError)
	}
}
