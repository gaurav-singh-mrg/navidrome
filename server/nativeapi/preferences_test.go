package nativeapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"

	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/model/request"
	"github.com/navidrome/navidrome/tests"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Preferences Endpoints", func() {
	var (
		ds    *tests.MockDataStore
		props *tests.MockedUserPropsRepo
		user  model.User
	)

	newRequest := func(method, body string) *http.Request {
		var r *http.Request
		if body == "" {
			r = httptest.NewRequest(method, "/preferences", nil)
		} else {
			r = httptest.NewRequest(method, "/preferences", strings.NewReader(body))
		}
		return r.WithContext(request.WithUser(r.Context(), user))
	}

	stored := func() string { return props.Data[user.ID+uiPreferencesKey] }

	BeforeEach(func() {
		props = &tests.MockedUserPropsRepo{}
		user = model.User{ID: "u1", UserName: "user"}
		ds = &tests.MockDataStore{MockedUserProps: props}
	})

	Describe("GET /preferences", func() {
		It("defaults to pagination when the user has no preferences", func() {
			w := httptest.NewRecorder()

			getPreferences(ds)(w, newRequest("GET", ""))

			Expect(w.Code).To(Equal(http.StatusOK))
			Expect(w.Body).To(MatchJSON(`{"listMode":"paginated"}`))
		})

		It("returns what was stored", func() {
			Expect(props.Put(user.ID, uiPreferencesKey, `{"listMode":"infinite"}`)).To(Succeed())
			w := httptest.NewRecorder()

			getPreferences(ds)(w, newRequest("GET", ""))

			Expect(w.Body).To(MatchJSON(`{"listMode":"infinite"}`))
		})

		It("falls back to the defaults when the stored value is unreadable", func() {
			Expect(props.Put(user.ID, uiPreferencesKey, `not json`)).To(Succeed())
			w := httptest.NewRecorder()

			getPreferences(ds)(w, newRequest("GET", ""))

			Expect(w.Code).To(Equal(http.StatusOK))
			Expect(w.Body).To(MatchJSON(`{"listMode":"paginated"}`))
		})
	})

	Describe("PUT /preferences", func() {
		It("stores the new preferences and returns them", func() {
			w := httptest.NewRecorder()

			setPreferences(ds)(w, newRequest("PUT", `{"listMode":"infinite"}`))

			Expect(w.Code).To(Equal(http.StatusOK))
			Expect(w.Body).To(MatchJSON(`{"listMode":"infinite"}`))
			Expect(stored()).To(MatchJSON(`{"listMode":"infinite"}`))
		})

		It("keeps preferences per user", func() {
			setPreferences(ds)(httptest.NewRecorder(), newRequest("PUT", `{"listMode":"infinite"}`))
			user = model.User{ID: "u2", UserName: "other"}
			w := httptest.NewRecorder()

			getPreferences(ds)(w, newRequest("GET", ""))

			Expect(w.Body).To(MatchJSON(`{"listMode":"paginated"}`))
		})

		It("rejects a body that is not JSON", func() {
			w := httptest.NewRecorder()

			setPreferences(ds)(w, newRequest("PUT", `nonsense`))

			Expect(w.Code).To(Equal(http.StatusBadRequest))
			Expect(stored()).To(BeEmpty())
		})

		DescribeTable("discards values the UI cannot render",
			func(body string) {
				w := httptest.NewRecorder()

				setPreferences(ds)(w, newRequest("PUT", body))

				Expect(w.Code).To(Equal(http.StatusOK))
				Expect(w.Body).To(MatchJSON(`{"listMode":"paginated"}`))
				Expect(stored()).To(MatchJSON(`{"listMode":"paginated"}`))
			},
			Entry("an unknown mode", `{"listMode":"whatever"}`),
			Entry("an empty payload", `{}`),
		)

		It("does not store unknown keys", func() {
			w := httptest.NewRecorder()

			setPreferences(ds)(w, newRequest("PUT", `{"listMode":"infinite","secret":"stash"}`))

			var kept map[string]any
			Expect(json.Unmarshal([]byte(stored()), &kept)).To(Succeed())
			Expect(kept).To(HaveLen(1))
			Expect(kept).To(HaveKeyWithValue("listMode", "infinite"))
		})
	})
})
