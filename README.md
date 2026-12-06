# ft_transcendence
AI-powered real estate CRM &amp; automation platform — manage leads, properties, and viewings from one clean dashboard, with AI-driven follow-ups and a built-in calendar &amp; notification system.

Start the Docker + WhatsApp MVP: see [dk/README.md](dk/README.md).

## Properties

The agency's listings: a catalogue with search, a detail page, a create/edit form, archiving, and photos.
Code: [apps/backend/src/properties](apps/backend/src/properties) and [apps/frontend/src/home/properties](apps/frontend/src/home/properties).
A beginner-friendly walkthrough of every file is in [docs/properties-explained.md](docs/properties-explained.md).

### Features

- **Catalogue** `/properties`: filters (city, sale/rent, type, bedrooms, min/max price), sort (newest, price up/down), pagination, loading / empty / error states.
- **Active / Hidden tabs**: archived properties are hidden from the normal list and from the AI assistant, and can be restored.
- **Detail page** `/properties/:id`: photo gallery, key facts, price per m², all details.
- **Create / edit form** `/properties/new`, `/properties/:id/edit`: one form, client-side checks, backend errors shown under each field.
- **Archive** with a confirmation dialog. Nothing is deleted: the status becomes `hidden`.
- **Photos**: up to 10 per property (JPG, PNG or WEBP, 5 MB max), checked in the browser and again on the server from the file's bytes. Previews before upload, an "Uploading..." button while sending, delete with a click. The first photo is the cover on the cards. Files get a random UUID name on disk and are only served to logged-in users of the same agency.
- **Roles**: `owner` and `moderator` can create, edit, archive, restore and manage photos. `staff` can only read; the buttons are hidden and the pages show a "View only" banner.
- **Multi-agency isolation**: every query is filtered by the `organization_id` from the JWT. Another agency's property answers **404**, so nobody can learn that it exists.

### Endpoints

All endpoints need `Authorization: Bearer <access token>`.

| Method | Path | Roles | What it does |
|---|---|---|---|
| GET | `/properties` | all | List. Query: `city`, `listing_type`, `property_type`, `status`, `minPrice`, `maxPrice`, `bedrooms`, `sort` (`newest`, `price_asc`, `price_desc`), `page`, `limit` (max 100). Without `status`, hidden properties are left out. Each item has its cover in `property_images`. |
| GET | `/properties/:id` | all | One property, with all its `property_images` (cover first). 404 if it is not in your agency. |
| POST | `/properties` | owner, moderator | Create. JSON body validated by `CreatePropertyDto`. |
| PATCH | `/properties/:id` | owner, moderator | Partial update (`UpdatePropertyDto`). `{ "status": "available" }` restores an archived property. |
| DELETE | `/properties/:id` | owner, moderator | Archive (sets `status` to `hidden`). |
| POST | `/properties/:id/images` | owner, moderator | Upload one photo: `multipart/form-data`, field `file`. 400 if it is not a real JPG/PNG/WEBP or the property already has 10 (the property row is locked, so two uploads at the same time cannot pass 10). 413 if it is over 5 MB. |
| DELETE | `/properties/:id/images/:imageId` | owner, moderator | Delete a photo. The others are renumbered, so there is always a cover (`display_order` 0). |
| GET | `/properties/:id/images/:imageId/file` | all | The photo file. 404 if it is not in your agency. The frontend loads it with the token and shows it from a blob URL (`SecureImage`). |

Errors: 400 for validation (`message` lists each problem), 401 for no or expired token, 403 for the wrong role, 404 when the property is not found in your agency.

### Modules covered

- **Use an ORM**: Prisma models `properties` and `property_images`. Filters are built as Prisma `where` / `orderBy` / `skip` / `take`, with no raw SQL.
- **Advanced search**: combined filters, sorting and pagination on the server, and filter state in the UI.
- **Advanced permissions** (part of it): the backend uses `AuthorizationGuard` + `@ROLES('owner', 'moderator')`, and the UI shows different views per role (staff is view-only).

### How to test

**Unit tests** (Jest, 76 tests in 5 files: DTO validation, filters, organization scoping, roles, photo upload and delete, upload errors):

```bash
cd apps/backend
bun ./node_modules/jest/bin/jest.js src/properties   # works on any Node version
# or: bun run test -- src/properties                 # needs Node >= 24.9 (NestJS 12 ships ESM)
```

**In the browser** (`make` in `dk/`, then http://localhost:5173):

1. Log in as an **owner**. Open Properties, click **Add property**, and submit an empty form: the errors show under the fields. Fill it in and save: you land on the detail page.
2. Click **Edit**, change the price, save. In **Photos**, choose 2–3 images (try a `.txt` renamed to `.png`: it is refused), upload them (the button shows "Uploading..."), and delete the cover: the next photo becomes the cover. A PDF or a photo over 5 MB is refused before upload.
3. Back on the list, the card shows the cover. Try the filters, the sort and **Next** / **Previous**.
4. On the detail page click **Archive**, then confirm: the property leaves the list. Open the **Hidden** tab and click **Restore**.
5. Log in as a **staff** user: there is a "View only" banner and no Add / Edit / Archive / Restore buttons. Opening `/properties/new` directly shows the banner instead of the form.
6. With a second agency's account, open the first agency's `/properties/<id>` URL: you get "This property isn't available" (the API answers 404).

**With curl** (`TOKEN` = an access token from the browser's network tab):

```bash
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/properties?city=Marrakech&sort=price_asc"
curl -X POST -H "Authorization: Bearer $TOKEN" -F "file=@photo.jpg" http://localhost:3000/properties/<id>/images
```

## WhatsApp voice interaction (Minor, 1 point claimed)

Customers can send a WhatsApp voice note to a linked agency. The AI service downloads the recording from WAHA and sends it to Gemini for transcription. Darija is transcribed in Arabic script. The assistant uses the transcript in the same agency conversation as text messages and replies with what it heard followed by its answer. The conversation stores the transcript. The AI service processes the audio in memory.

To demonstrate, add an available listing in Rabat and send the agency a WhatsApp voice note asking «واش عندكم شي شقة فالرباط؟». Compare the returned transcript with what you said, check the reply against the agency’s listings, then ask a follow-up by text. The demo needs a linked phone, WAHA media downloads, and a configured Gemini key.

## Resources

### AI usage
<!-- Each team member: describe how AI was used for your part (subject, Chapter VI). -->

**Properties slice (Badr):** I built the Properties backend and the catalogue
(filters, sorting, pagination) myself, with Claude as a tutor for explanations,
reviews and debugging. To finish on time, I used Claude Code to implement the
remaining features from my specification, then reviewed, tested and documented them.
