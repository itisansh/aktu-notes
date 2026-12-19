# Phase 5: combined Notes listing

Notes now uses the existing `type=notes,handwritten` catalogue query for educators, subjects and files. The server returns each document/subject once with accurate totals. Subject and material lists use normal 20-item pages; the previous first-50-files-per-type and 200-subject client limits are removed.

Opening a subject resets to all available notes, including regular unit files, handwritten files and one-shot files. Only Handwritten and One Shot style controls are shown. Tap an active control again to restore the combined list. Selecting a style resets to page 1; the backend applies `noteStyle` before pagination. Unit metadata and access rules are unchanged. The dedicated Handwritten, PYQ and Syllabus sections keep their existing type scope.

Educator descriptions no longer make unverified quality or subject-specific claims. The global One Shot/Handwritten block is explicitly labelled a preview; choose an educator and subject to browse the complete paginated list. The preview remains limited and does not claim complete catalogue counts.

The catalogue cache key includes the selected style. Subject/educator changes reset style/page state. Searches and source filters remain in the server query. Failed requests show the existing error state rather than silently treating partially merged results as the complete list.

Cleanup removed redundant client list-merging/counting and capped multi-request subject loaders. Regression tests cover 130 files in one subject, 230 subjects, style filters beyond page 1, distinct source counts, unrelated source/year exclusion and unchanged dedicated section scopes.

Deploy the backend before distributing the updated APK: older backends reject the new `noteStyle` parameter. Phone checks remain required: open Notes -> educator -> subject; see both styles by default; use each filter, clear it by tapping again, traverse pages, change educator/subject, search, and confirm PDF reading/download restrictions are unchanged.
