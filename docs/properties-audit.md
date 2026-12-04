# Properties slice: audit before the evaluation (2026-12-03)

Scope: `apps/backend/src/properties/**`, `apps/frontend/src/home/properties/**`, the 4 `/properties` routes in `App.tsx`. Branch `bael-bad`.

How it was tested:
- **Live API**: 115 black-box cases with `curl` against the running Docker stack, through nginx (`https://localhost:5173/api`) **and** directly on the backend container (to separate nginx limits from backend rules). Two temporary agencies (owner, moderator and staff tokens for agency A, an owner for agency B) were created and **deleted afterwards**, together with their properties, rows and files on disk.
- **Concurrency**: 15 uploads at the same time, 5 PDFs at the same time, deletes + uploads mixed, two `PATCH` at the same time, archive while a form is open.
- **Jest**: `bun ./node_modules/jest/bin/jest.js src/properties` → **77 / 77** (65 before the audit).
- **Frontend**: `eslint src/home/properties` → 0 problems; `tsc -b` → 0 errors in `home/properties` and `App.tsx` (errors remain in teammates' files, see TEAM-NOTES 14). Code review of every page.
- **Not done**: a real browser run. There is no Chrome / Chromium / Playwright on this machine, and installing one means a new tool. The checks that need Chrome are in section 5.

---

## 1. Test results

Legend: **pass** = worked before the audit · **fixed** = was wrong, fixed in this audit (commit in section 3) · **not fixed** = outside my slice (TEAM-NOTES).

### 1.1 Backend: `/properties` API

| Endpoint | Case | Expected | Result |
|---|---|---|---|
| `POST /properties` | owner / moderator, valid body (sale, rent) | 201 | pass |
| | staff | 403 | pass |
| | no token / forged token | 401 | pass |
| | `{}` / malformed JSON / array body | 400 | pass |
| | price −5, 0, `"1500000"` (string), 1e15 | 400 | pass |
| | price `100.555` (3 decimals) | 400 | **fixed** (was 201, saved as 100.56) |
| | bedrooms −1, 2.5, 101 · area −1 | 400 | pass |
| | city `Paris`, bad `property_type`, bad `listing_type` | 400 | pass |
| | title 256 chars, description 5001, address 256 | 400 | pass |
| | title `"   "` (only spaces) | 400 | **fixed** (was 201) |
| | unknown fields `organization_id`, `status`, `id` | 400 | pass |
| `GET /properties` | owner, staff | 200 | pass |
| | other agency's properties in the list | never | pass |
| | no token | 401 | pass |
| | `city=rabat` (case-insensitive), `listing_type`, `property_type`, price range, `minPrice=0`, `bedrooms=2` (≥) | 200, right rows | pass |
| | `sort=price_asc` / `price_desc` / default newest | right order | pass |
| | `page=2&limit=2` | 2nd slice | pass |
| | `status=hidden` → only archived; default → no archived | right rows | pass |
| | bad `sort`, `page=0`, `page=abc`, `limit=1000`, `minPrice=-1`, `maxPrice=abc`, `bedrooms=1.5`, bad `listing_type`/`status`, unknown `foo=bar`, `city` twice | 400 | pass |
| | `city` 300 chars | 400 | **fixed** (was 200 `[]`) |
| | `minPrice=500&maxPrice=100` | 400 with clear message | **fixed** (was 200 `[]`) |
| `GET /properties/cities` | owner; no token | 200 (only my agency, A→Z); 401 | pass |
| `GET /properties/:id` | owner, staff | 200 | pass |
| | no token | 401 | pass |
| | other agency's id (IDOR) / unknown id | 404 | pass |
| | `not-a-uuid` | 400 | pass |
| `PATCH /properties/:id` | owner, moderator | 200 | pass |
| | staff / no token | 403 / 401 | pass |
| | other agency (IDOR) / unknown id / bad uuid | 404 / 404 / 400 | pass |
| | `title: null`, `title: ""`, price −1, `status: "deleted"`, `organization_id`, city not in list | 400 | pass |
| | `bedrooms: null` (clear the value) | 200 | pass |
| `DELETE /properties/:id` (archive) | owner | 200, leaves the list, appears in Hidden | pass |
| | staff / other agency | 403 / 404 | pass |
| `PATCH {status:"available"}` (restore) | owner / staff | 200 / 403 | pass |
| `POST /properties/:id/images` | jpg, png (moderator), webp, pdf | 201 | pass |
| | staff / no token / other agency / bad uuid | 403 / 401 / 404 / 400 | pass |
| | text file named `.jpg`; `.exe` sent as `image/png` | 400 (magic bytes) | pass |
| | 6 MB jpg / 11 MB pdf (direct on backend) | 413 | pass |
| | 2 MB jpg / 7 MB pdf (direct on backend) | 201 | pass |
| | 2 MB jpg / 7 MB pdf **through nginx** | 201 | **not fixed**: nginx 413 (1 MB default), TEAM-NOTES 10 |
| | no file / two files | 400 | pass |
| | file under field `photo` instead of `file` | 400 | **fixed** (was **500**) |
| `GET …/images/:imageId/file` | owner, staff | 200 | pass |
| | no token / other agency / image id under another property | 401 / 404 / 404 | pass |
| | `..%2F..%2Fetc%2Fpasswd` | refused | pass (404 via nginx, 400 direct) |
| | PDF headers | `application/pdf`, `nosniff`, `attachment` | pass |
| `DELETE …/images/:imageId` | owner | 200, file gone, orders renumbered 0,1… | pass |
| | staff / other agency / via another property / bad uuid / twice | 403 / 404 / 404 / 400 / 404 | pass |

Final run: **113 / 115 pass through nginx** (the 2 failures are the nginx 1 MB limit), **114 / 115 direct** (the 1 "failure" is the traversal case answering 400 instead of 404, both are safe refusals).

### 1.2 Concurrency (two users at the same time)

| Case | Expected | Before | After |
|---|---|---|---|
| 15 photo uploads at once on an empty property | 10 × 201, 5 × 400, orders 0…9 | **15 × 201**, orders `0 0 0 1 1 1 …` (several covers) | **fixed**: 10 × 201 + 5 × 400, orders 0…9 |
| 3 then 3 PDFs at once (limit 3) | 3 × 201, then 3 × 400, orders 0,1,2 | 3 × 201 but all `display_order` 0 | **fixed**: 5 at once → 3 × 201 + 2 × 400, orders 0,1,2 |
| 4 deletes + 3 uploads at once (10 photos) | 9 photos, orders 0…8 | – | pass (after fix) |
| A saves the price, B saves the title from the same form | no silent loss | **A's price lost** (B's old form overwrote it) | **fixed**: first save 200, second **409** + Reload button |
| A archives while B has the edit form open, B saves | B is told | 200 (edit applied to an archived property) | **fixed**: 409 |
| Restore (no version sent) still works | 200 | 200 | pass |
| Rejected upload leaves a file on disk | no orphan | – | pass (0 orphan files after all tests) |

### 1.3 Frontend (code review + lint + types)

| Page / part | Case | Expected | Result |
|---|---|---|---|
| List | loading / empty / "no match" + Clear filters / error + Try again | each state shown | pass |
| List | filters + sort + Previous/Next, `setPage(1)` on every filter change | correct | pass |
| List | old request answering after a newer one (typing in price) | newest list stays | **fixed** (old answers ignored) |
| List | min price > max price | message, no request | **fixed** |
| List | staff | no "Add property", no Restore, View-only banner | pass |
| List | tabs Active / Hidden for screen readers | `aria-pressed` | **fixed** |
| Detail | loading / 404 + 400 / error / archived banner | shown | pass; 404 text **fixed** (said "archived") |
| Detail | staff: no Edit / Archive / Restore | hidden | pass |
| Detail | archive modal: Escape, focus, labels | keyboard usable | **fixed** |
| Detail | gallery thumbnails | labelled, selected state | **fixed** |
| Form | every field validated in the browser like the DTO | yes | **fixed** (lengths, max values, decimals, lists were missing) |
| Form | backend 400 messages under the right field | yes | pass (`errorsFromBackend`) |
| Form | 409 from a concurrent edit | message + Reload | **fixed** (new) |
| Form | staff typing `/properties/new` | View-only banner, no form | pass |
| Form | controlled inputs (no uncontrolled → controlled warning) | all inputs have `value` from state, `""` for null | pass |
| Photos / PDFs | client checks (type, size, count), real % bar, preview, delete | yes | pass |
| Photos / PDFs | keyboard can reach "Choose photos" / "Add PDF" | Tab reaches them | **fixed** (were `display:none`) |
| Photos / PDFs | proxy 413 (HTML page) | readable message | **fixed** ("file too large") |
| All | React keys on every list | stable ids | pass |
| All | effects: cleanup of blob URLs and cancelled loads | yes | pass (`SecureImage`, previews), list **fixed** |
| All | labels on inputs / buttons | `<label>` wraps inputs, `aria-label` on icon buttons and filters | pass |
| All | phone width | `grid-cols-1` → `sm:` / `lg:`, `min-w-0`, `wrap-break-word`, thumbnails in `overflow-x-auto` | pass in review; **check in Chrome** (section 5) |
| All | Chrome console clean | – | **check in Chrome** (section 5) |

---

## 2. Subject checklist

| Requirement (quoted) | Status | Where | What to show the evaluator |
|---|---|---|---|
| III.2 "No warnings or errors about the Javascript code should appear in the browser console." | OK in review (needs a Chrome check) | stable `key`s, effect cleanups (`Properties.tsx:137`, `SecureImage.tsx`), controlled inputs | Open DevTools console, browse list → detail → edit → upload → archive → restore. Only possible red line: a network 401 when the token expires (TEAM-NOTES 16). |
| III.2 "Your website must be compatible with the latest stable version of Google Chrome." | OK (standard APIs only: fetch, XHR progress, `URL.createObjectURL`, `window.open`) | `property.ts:171` | Do the defense in Chrome. |
| III.2 "Multi-user Support … Concurrent actions by different users are handled properly … No data corruption or race conditions occur with simultaneous user actions." | **fixed** | upload / delete lock `property-images.service.ts:84`, `:136`, `:160`; edit lock `properties.service.ts:94-99`, `update-property.dto.ts:91`, `PropertyForm.tsx:215-217` | Two browsers (owner + moderator) on the same Edit page: save in one, then in the other → "Someone else changed this property…" + Reload. Explain `FOR UPDATE` for photos (15 parallel uploads → 10). |
| III.3 "A frontend that is clear, responsive, and accessible across all devices." | OK + **fixed** (keyboard file pickers, modal, aria) | `ui.ts`, `PhotoPicker.tsx:79`, `ConfirmModal.tsx:27` | Chrome device toolbar at 375 px: no horizontal scroll. Tab through the edit page and add a photo with the keyboard only. |
| III.3 "All forms and user inputs must be properly validated in both the frontend and backend." | **fixed** (both sides now have the same rules) | `PropertyForm.tsx:89` (`validate`), DTOs `create-property.dto.ts`, `update-property.dto.ts`, `query-property.dto.ts`, `Properties.tsx:91` (price filter) | Type 101 bedrooms / 3-decimal price: message under the field. Then show the same rule in the DTO and a curl that gets 400. |
| III.3 "The database must have a clear schema and well-defined relations." | OK for my tables; PDFs share `property_images` (documented) | `schema.prisma:46` (`properties` → `organizations`, cascade), `:84` (`property_images` → `properties`, cascade) | Every property has `organization_id` (FK); images cascade on delete. Mention the optional `property_files` proposal (TEAM-NOTES 9/17). |
| III.3 "Any connection to the backend … must use HTTPS." | My calls OK; HTTPS itself is team-level | All calls use `API_URL` (`property.ts:1`, `:174`, `apiFetch`); nothing hard-codes `http://` in `home/properties` | Network tab: requests go to `https://localhost:5173/api/...`. Fallback in `lib/api.ts:2` is team-level (TEAM-NOTES 12). |
| III.3 "Store credentials … in a local .env file that is ignored by Git, and provide an .env.example file." | OK: the slice needs **no** new env var | `UPLOAD_DIR` is derived from `process.cwd()` | Nothing to add to `.env.example`. |
| Minor "Implement advanced search functionality with filters, sorting, and pagination." | OK | `properties.service.ts:14-50`, `Properties.tsx:91-137` | City (from my agency's cities), sale/rent, type, bedrooms ≥, min/max price, sort by price/newest, Previous/Next. Show that a bad query is a 400. |
| Minor "File upload and management system": multiple types | OK | `detectFileType` (jpg/png/webp/pdf) | Photos + PDF documents on the Edit page. |
| … client-side and server-side validation (type, size, format) | OK | client `property.ts:118`, `:129`; server Multer 10 MB, magic bytes `property-images.service.ts:67`, 5 MB photos, 10 / 3 per property | Rename a `.txt` to `.jpg` and upload it with curl → 400. |
| … secure file storage with proper access control | OK | random UUID names, protected route `properties.controller.ts:105`, agency check `findFileName` `:114` | Copy a photo URL, open it without token → 401; with another agency's token → 404. |
| … file preview | OK | `SecureImage.tsx`, blob previews, PDF "Open" | Gallery + previews before upload + PDF in the browser viewer. |
| … progress indicators for uploads | OK | `property.ts:178` (`xhr.upload.onprogress`), `UploadProgress.tsx:15` | Upload a few MB (after the nginx fix) and show the % bar. |
| … ability to delete uploaded files | OK | `DELETE …/images/:imageId`, row + file + renumber in one locked transaction | Delete the cover → the next photo becomes the cover. |
| Minor "Use an ORM for the database." | OK | Prisma everywhere; one tagged-template `$queryRaw` for the row lock (parameterised) | Explain why the lock line is raw (Prisma has no `FOR UPDATE`). |
| Major "Advanced permissions system" → "Different views and actions based on user role." | OK | backend `@ROLES('owner','moderator')` on every write (`properties.controller.ts:46,53,63,79,91`); frontend `canManageProperties`, `ViewOnlyBanner` (`Properties.tsx:166,175`, `PropertyDetail.tsx:160,200`, `PropertyForm.tsx:279`) | Log in as staff: no Add/Edit/Archive/Restore/upload, banner shown; curl as staff → 403. |
| Major "Use a framework for both the frontend and backend." | OK | NestJS module / controller / services / DTOs / guards / pipes / exception filter; React function components + hooks + React Router | Walk through `properties.module.ts` and the controller decorators. |

---

## 3. Bugs found and the commit that fixed each one

| # | Bug | Severity | Commit |
|---|---|---|---|
| 1 | Parallel uploads went past the 10 photos / 3 PDFs limit and created duplicate `display_order` (several covers) | **rejection risk** (race condition) | `534e272` properties: lock the property row during upload/delete |
| 2 | File sent under another form field → **500** (Multer 2 message not mapped by Nest) | high | `9088673` wrong upload form field gives 400 instead of 500 |
| 3 | Title of spaces accepted; price/area with 3 decimals silently rounded; `city` query unbounded; min > max price gave an empty list | medium (validation) | `dd37c55` stricter validation |
| 4 | TypeScript errors in two spec files (one old, one from fix 1) | low | `139d0f7` fix TypeScript errors in the specs |
| 5 | Two users editing the same property: the second save erased the first (lost update); saving a form opened before an archive succeeded | **rejection risk** (data corruption) | `52da457` two users editing the same property can't erase each other's changes (409) |
| 6 | List: an old request could overwrite the newest results; min > max price not handled; tabs without state for screen readers | medium | `06a1c7a` properties list: ignore old answers, check min/max price… |
| 7 | Form: lengths, max values, decimals, type lists not checked in the browser | medium (subject: validation on both sides) | `745dcd5` property form: check every field like the backend |
| 8 | File pickers unreachable with the keyboard (`display:none`); modal without Escape / focus / labels | medium (accessibility) | `778888d` keyboard can reach the file pickers; archive dialog closes with Escape |
| 9 | Proxy 413 (HTML page) shown as "Upload failed" | low | `e9e8c8b` clear message when the proxy refuses a big upload |
| 10 | Detail 404 said "It was archived" (archived ones open fine); thumbnails unlabelled | low | `57bcf64` property detail: right 404 text, labelled gallery thumbnails |

Plus the docs commit (this file + `properties-explained.md`).

---

## 4. Remaining risks for the evaluation (highest impact first)

1. **nginx 1 MB upload limit** (team, TEAM-NOTES 10). A real phone photo fails through `https://localhost:5173`. That hurts the File upload module and looks like a bug in my slice. One line: `client_max_body_size 11m;`. **Ask for it before the defense.**
2. **Console errors from other pages / the token refresh** (team, TEAM-NOTES 16). III.2 is a rejection rule for the whole project. My pages are clean in review, but nobody has run Chrome yet. Do section 5.
3. **Uploads lost on `docker compose up --build`** (team, TEAM-NOTES 1). Photos of the demo data disappear; one row already points to a missing file (TEAM-NOTES 15). Add the volume, or re-upload the demo photos just before the defense.
4. **HTTPS fallback in `lib/api.ts`** (team, TEAM-NOTES 12). Fine with the Docker `.env`, but an evaluator reading the code may ask about `http://localhost:3000`.
5. **Role change takes up to 15 min for the backend** (team, TEAM-NOTES 8). If the evaluator changes a user's role live, the UI and the API disagree for a while. Know how to explain it.
6. **PDFs stored in `property_images`** (schema question). It works and is documented, but "clear schema" questions may come; know the `property_files` proposal.
7. **Pagination size 3** (`Properties.tsx:68`). It shows pagination quickly, but 3 cards per page on a 3-column grid can look odd. Change it to 9 or 12 if you prefer (one line).
8. **Backend hot reload broken in Docker** (team, TEAM-NOTES 11). Not visible to the evaluator, but if you edit backend code during the defense, run `docker restart backend`.

---

## 5. To test by hand in Chrome before the defense

1. DevTools → **Console** open (and "Preserve log"), as **owner**: list → each filter → sort → Next/Previous → Hidden tab → detail → Edit → add 2 photos + 1 PDF (watch the % bar) → delete the cover → Open/Download the PDF → Archive → Restore. Console must stay empty (no red, no yellow).
2. Same tour as **staff**: no Add / Edit / Archive / Restore / file buttons, View-only banner everywhere, `/properties/new` and `/properties/<id>/edit` typed by hand show the banner.
3. **Two browsers** (normal + incognito, owner + moderator) on the same Edit page: save in A, then save in B → B shows the conflict message + Reload, nothing lost.
4. Device toolbar **375 px** (iPhone SE) on list, detail, edit: no horizontal scroll; modal fits; filter grid in one column.
5. **Keyboard only** on the Edit page: Tab to every field, "Choose photos" (focus ring visible, Enter/Space opens the picker), Archive → Escape closes the dialog.
6. Upload a **2–4 MB** phone photo through `https://localhost:5173` (after the nginx fix) and a 6 MB one (must say 5 MB max).
7. Form errors: empty title, 3-decimal price, 101 bedrooms → messages under the fields. The browser now blocks every case the backend refuses, so to show the backend side use curl (`POST /properties` with `"price": 100.555` → 400 `price must be a number conforming to the specified constraints`) and point at `errorsFromBackend` (`PropertyForm.tsx:135`), which puts such a message under the field named by its first word.
8. Copy a photo URL from the Network tab, open it in a new tab without the token → 401.

---

## 6. Follow-up (2026-12-04): a teammate's test on `main` (PR #59, older than `bael-bad`)

Each point was first checked on the current `bael-bad`; only what was still broken was changed.

| Page / endpoint | Case | Expected | Result on `bael-bad` |
|---|---|---|---|
| Form (every field) | wrong price, then corrected | the old message disappears as soon as the field changes | **fixed** `c4a4bb4` (was: stayed until the next submit) |
| Form (every field) | leave a field that is still wrong (Tab / click away) | its message appears | **fixed** `c4a4bb4` (one `onBlur` on the form + `name` on each input) |
| Form | backend 400 message under a field, then the field is edited | message disappears | **fixed** `c4a4bb4` |
| List | min price > max price | inline "Min price must be lower than max price" under the price inputs, red inputs, **no request**; backend still answers 400 | **pass**: already fixed by `06a1c7a` (main doesn't have it yet) |
| List, detail, create, edit at 375 px | the layout's floating sidebar toggle (`fixed top-3.5 left-3.5`, 36 px) covers "Back to property" / the title | nothing covered | **fixed** `19a6d51` (`pageClass` has 64 px top padding up to `xl`; layout files untouched). Static check: every page wrapper (8 places) uses `pageClass`. **To check in Chrome** (no browser on this machine). |
| `GET /properties/images/file/:filename` (old public route) | no token, and with a token | 404 | **pass** (404 through nginx and directly on the backend) |
| `/uploads/...`, `/uploads/properties/...`, `/:filename` | public access to the files | not the file | **pass** (backend 404; the frontend answers its own HTML page, not the photo bytes; the frontend container doesn't even mount the uploads folder). No `useStaticAssets` / `ServeStatic` / nginx `location /uploads` anywhere |
| `GET /properties/:id/images/:imageId/file` | no token / other agency / same agency | 401 / 404 / 200 | **pass** |
| `DELETE /properties/:id` | soft delete, called "Archive" in the UI | button, dialog, toast say "Archive" | **pass** (no code change). Why, with the real foreign keys, is now in `properties-explained.md` §2.2 and question 7 |

Temporary test data (2 agencies, 1 property, 1 photo) was deleted afterwards (rows and file).
