package nativeapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"

	"github.com/navidrome/navidrome/model/criteria"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Criteria Endpoints", func() {
	Describe("GET /criteria/fields", func() {
		var fields []criteriaField

		BeforeEach(func() {
			w := httptest.NewRecorder()
			getCriteriaFields(w, httptest.NewRequest(http.MethodGet, "/criteria/fields", nil))

			Expect(w.Code).To(Equal(http.StatusOK))
			Expect(json.NewDecoder(w.Body).Decode(&fields)).To(Succeed())
		})

		byName := func(name string) criteriaField {
			for _, f := range fields {
				if f.Name == name {
					return f
				}
			}
			Fail("field not found: " + name)
			return criteriaField{}
		}

		It("returns every field with its type", func() {
			Expect(byName("title").Type).To(Equal(criteria.FieldTypeString))
			Expect(byName("playcount").Type).To(Equal(criteria.FieldTypeNumber))
			Expect(byName("dateadded").Type).To(Equal(criteria.FieldTypeDate))
			Expect(byName("loved").Type).To(Equal(criteria.FieldTypeBoolean))
		})

		It("flags the fields that support isMissing/isPresent", func() {
			Expect(byName("lyrics").SupportsMissing).To(BeTrue())
			Expect(byName("title").SupportsMissing).To(BeFalse())
		})

		It("omits aliases and the sort-only pseudo-field", func() {
			names := make([]string, 0, len(fields))
			for _, f := range fields {
				names = append(names, f.Name)
			}

			Expect(names).ToNot(ContainElement("random"))
			Expect(names).ToNot(ContainElement("albumtype"))
			Expect(names).To(ContainElement("releasetype"))
		})

		It("returns the fields sorted by name", func() {
			sorted := slices.IsSortedFunc(fields, func(a, b criteriaField) int {
				return strings.Compare(a.Name, b.Name)
			})

			Expect(sorted).To(BeTrue())
		})
	})
})
