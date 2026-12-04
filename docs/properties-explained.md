# The Properties slice, explained

This guide is for someone who knows C/C++ and is new to TypeScript, React and NestJS.
It covers every file of the Properties feature: what the file does, its important blocks line by line, how one request travels from the browser to Postgres and back, why each security check exists, and the questions an evaluator is likely to ask.

---

## 0. Ten ideas you need first (with C/C++ comparisons)

| Idea | In one sentence | C/C++ comparison |
|---|---|---|
| **TypeScript** | JavaScript plus types. The types are checked at compile time (`tsc`), then **erased**: at runtime it is plain JavaScript. | Like C++ templates/typedefs that disappear after compilation. A type does not check anything at runtime, which is why we need DTOs (see below). |
| `const` / `let` | `const` cannot be reassigned, `let` can. | `const int x` vs `int x`. |
| `type Foo = {...}` / `interface` | Describes the shape of an object. | A `struct` declaration with no code. |
| `?` and `null` | `bedrooms?: number` means the field may be missing. `number \| null` means it may be `null`. | Like a pointer that may be `NULL`. |
| `async` / `await` | `await f()` pauses this function until `f` finishes (a network call, the DB), without blocking the whole program. | Like a blocking `read()` call, except the thread keeps serving other requests while it waits. |
| **Arrow function** `(a) => a + 1` | A short way to write a function. | A lambda: `[](int a){ return a + 1; }`. |
| `...obj` (spread) | Copies all the fields of `obj` into a new object. | `memcpy` of a struct, then overwrite some fields. |
| **Decorator** `@Get()` | A function attached to a class, method or field that registers metadata ("this method answers GET"). NestJS reads that metadata at startup. | A bit like a macro that registers the function in a table. |
| **React component** | A function that returns HTML-like markup (JSX). React calls it again every time its data (state) changes. | A `draw()` function called again whenever the data changes. |
| **Hook** (`useState`, `useEffect`) | `useState` keeps a variable alive between two calls of the component. `useEffect` runs code after drawing (for example, loading data). | `useState` ≈ a `static` variable that belongs to one component instance. |

---

## 1. The big picture

```
Browser (React page)
   │  user clicks / types
   ▼
React component (Properties.tsx, PropertyForm.tsx, …)
   │  apiFetch("/properties?city=Rabat")
   ▼
lib/api.ts  ── adds "Authorization: Bearer <JWT>", retries once after refreshing the token on 401
   │  HTTP over the network
   ▼
NestJS backend (port 3000)
   ├─ ValidationPipe (main.ts): turns JSON / query string into a DTO and validates it  → 400 if bad
   ├─ AuthenticationGuard: checks the JWT signature, puts { sub, organizationId, role } in req.user → 401
   ├─ AuthorizationGuard + @ROLES('owner','moderator'): checks req.user.role → 403
   ├─ Controller (properties.controller.ts): reads params, calls the service, turns null into 404
   ├─ Service (properties.service.ts): business rules, builds the Prisma query WITH organization_id
   ▼
Prisma (ORM): turns { where: {...} } into a SQL query
   ▼
PostgreSQL: tables properties and property_images
   ▲
   └─ the rows go back up the same way, as JSON, and React draws them
```

> Order inside NestJS: **guards → interceptors (Multer, for uploads) → pipes (DTO validation) → controller method**. That is why a staff user who tries to upload is refused (403) before the file is even read.

---

## 2. Backend files (`apps/backend/src/properties/`)

### 2.1 `properties.module.ts`: wiring

```ts
@Module({
  controllers: [PropertiesController],
  providers: [PropertiesService, PropertyImagesService]
})
export class PropertiesModule {}
```

- A **module** groups the pieces of one feature. `app.module.ts` imports `PropertiesModule`, and that is how the routes exist.
- `providers` are the classes NestJS creates for us: one instance each, shared. When a constructor asks for `PropertiesService`, Nest passes that instance in. This is **dependency injection**: we never write `new PropertiesService(...)` ourselves.
- `PrismaService` is not listed because `PrismaModule` is global in this project.

### 2.2 `properties.controller.ts`: the HTTP door

```ts
@Controller('properties')                       // every route here starts with /properties
export class PropertiesController {
  constructor (private properties: PropertiesService, private images: PropertyImagesService) {}
```
- `private properties: PropertiesService` in the constructor declares a field **and** asks Nest to inject the service, in one line.

**List**
```ts
@Get('')
@UseGuards(AuthenticationGuard)                 // must be logged in (valid JWT)
async getAll(@Query() query: QueryPropertyDto, @Req() req: any){
    return this.properties.findAll(req.user.organizationId, query);
}
```
- `@Query()` takes the query string (`?city=Rabat&page=2`). Because its type is `QueryPropertyDto`, the global `ValidationPipe` converts and validates it first.
- `req.user.organizationId` was written by `AuthenticationGuard` from the **signed JWT**. The client cannot change it. We never read the agency from the URL or the body.
- No `@ROLES` here: every role, including staff, can read.

**Cities of my agency** (for the City filter)
```ts
@Get('cities')                                  // GET /properties/cities → ["Agadir", "Rabat"]
@UseGuards(AuthenticationGuard)
async getCities(@Req() req: any){
    return this.properties.findCities(req.user.organizationId);
}
```
- **Why it must be declared before `@Get(':propertyId')`:** Nest checks the routes **in the order they are written** and uses the first one that matches. `':propertyId'` is a variable: it matches *any* word, including `cities`. If `getOne` came first, `GET /properties/cities` would go to `getOne` with `id = "cities"`, and `ParseUUIDPipe` would answer **400 "uuid is expected"**. The new route would never run. Fixed paths (`cities`) go first, variable paths (`:propertyId`) last. It is like a C `if / else if` chain: put the specific case before the general one.
- Same agency rule as everywhere: the agency comes from the token, so you only see your own cities.

**One property**
```ts
@Get(':propertyId')
@UseGuards(AuthenticationGuard)
async getOne(@Param('propertyId', ParseUUIDPipe) id: string, @Req() req: any){
    const property = await this.properties.findOne(id, req.user.organizationId);
    if (!property)
        throw new NotFoundException('Property not found');   // → HTTP 404
    return property;                                         // → HTTP 200 + JSON
}
```
- `ParseUUIDPipe` refuses anything that is not a UUID (400) before we touch the database.
- The service returns `null` both when the id does not exist **and** when it belongs to another agency. Both cases give the same 404, so an attacker cannot tell them apart.
- `throw new NotFoundException(...)` works like a C++ exception: Nest catches it and sends `{ statusCode: 404, message: ... }`.

**Create / update / archive**
```ts
@Post('')
@UseGuards(AuthenticationGuard, AuthorizationGuard)    // 1) logged in  2) role allowed
@ROLES('owner', 'moderator')                           // the allowed roles, read by AuthorizationGuard
async create(@Body() dto: CreatePropertyDto, @Req() req: any){
    return this.properties.create(dto, req.user.organizationId);
}
```
- `@Body()` is the JSON body, already validated against `CreatePropertyDto`.
- PATCH and DELETE work the same way, with `null` → 404.
- **DELETE does not delete.** It archives (`status = 'hidden'`), so data is never lost and it can be restored. This is a **soft delete**. Why not a real `DELETE FROM properties`? Because other tables point to the property (`schema.prisma`):

  | Table | Relation to `properties` | What a real delete would do |
  |---|---|---|
  | `leads.property_id` | `onDelete: NoAction` | **fails** with a foreign-key error (→ 500) as soon as one lead is interested in the property |
  | `property_matches` (AI matching) | `onDelete: NoAction` | **fails** the same way |
  | `Visit` (booking) | `onDelete: Cascade` | **deletes every visit** of the property, and their history, without warning |
  | `conversations.property_id` | optional, no rule → `SET NULL` | the chat history loses which property it was about |
  | `property_images`, `property_documents` | `onDelete: Cascade` | deletes the photos/PDF rows (the files would stay on disk as orphans) and the AI text |

  With the archive, none of this happens: the row stays, every link stays valid, the property just leaves the default list (`status: { not: 'hidden' }`) and the clients/assistant, and **Restore** (`PATCH { status: 'available' }`) brings it back. The HTTP method is still `DELETE` (REST meaning: "remove it from the catalogue"), but the UI never says "Delete" for a property: the button, the dialog and the toast all say **Archive**. Only photos and PDFs have a real "Delete", because they are files nothing else points to.

**Images**
```ts
@Post(':propertyId/images')
@UseGuards(AuthenticationGuard, AuthorizationGuard)
@ROLES('owner', 'moderator')
@UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PDF_SIZE, files: 1 } }))
async uploadImage(@Param('propertyId', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedImageFile | undefined, @Req() req: any){
```
- `FileInterceptor('file', …)` runs **Multer**, the library that reads `multipart/form-data` (the format browsers use to send files). `'file'` is the form field name.
- `limits.fileSize`: Multer stops reading after 10 MB (the PDF limit) and Nest answers **413 Payload Too Large**. A huge file is never fully loaded into memory. The service then applies the smaller 5 MB limit to photos.
- The same route takes photos **and** PDFs; the service decides which one it is from the bytes.
- `@UploadedFile()` gives the file object (`buffer` = the bytes, in memory).
- `@UseFilters(UploadErrorFilter)` (`upload-error.filter.ts`): a bad multipart form (file sent under the field `photo`, two files…) is a **400**, not a 500. Multer 2 says "Unexpected file field" but NestJS only recognises "Unexpected field", so without the filter the user got a 500. The filter answers 400 (or 413 for a too big file) for every `MulterError` and lets Nest handle every other error as usual.

```ts
@Get(':propertyId/images/:imageId/file')
@UseGuards(AuthenticationGuard)
async serveImage(@Param('propertyId', ParseUUIDPipe) id, @Param('imageId', ParseUUIDPipe) imageId, @Req() req, @Res() res){
    const filename = await this.images.findFileName(id, imageId, req.user.organizationId);
    if (!filename) throw new NotFoundException('Image not found');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    if (filename.endsWith('.pdf')) res.setHeader('Content-Disposition', 'attachment; filename="document.pdf"');
    res.sendFile(filename, { root: UPLOAD_DIR }, (err) => { ... 404 ... });
}
```
- Sends one photo or PDF, **only** to a logged-in user (401 otherwise) of the **same agency** (404 otherwise). See section 7 for why.
- The URL only carries two UUIDs. The file name comes from the database row (`findFileName`), never from the URL.
- `nosniff` tells the browser to trust our `Content-Type` and never treat the file as HTML or script. `no-store`: a private file must not stay in a shared cache.

### 2.3 `properties.service.ts`: the queries

```ts
async findAll(organizationId: string, query: QueryPropertyDto){
    const page = Number(query.page) || 1;          // "|| 1": if missing or 0 → 1
    const limit = Number(query.limit) || 20;
    const where: any = { organization_id: organizationId};   // ALWAYS the first condition
    let orderBy: any = {created_at: 'desc'};                  // default: newest first
    if (query.city) where.city = query.city;
    ...
    if (query.status) where.status = query.status;
    else              where.status = {not: 'hidden'};         // archived are hidden by default
    if (query.minPrice || query.maxPrice) where.price = {};
    if (query.maxPrice) where.price.lte = Number(query.maxPrice);   // lte = "<="
    if (query.minPrice) where.price.gte = Number(query.minPrice);   // gte = ">="
    if (query.bedrooms) where.bedrooms = { gte: Number(query.bedrooms)};  // "3+" bedrooms
    if (query.sort === 'price_asc')  orderBy = { price: 'asc'};
    if (query.sort === 'price_desc') orderBy = { price: 'desc'};
    return this.prisma.properties.findMany({
        where, orderBy,
        skip: (page - 1) * limit,       // page 3, limit 10 → skip 20 rows
        take: limit,                    // → SQL LIMIT
        include: { property_images: { orderBy: { display_order: 'asc' }, take: 1 } },  // the cover
    });
}
```
- We build a plain object `where` step by step; Prisma turns it into SQL: `WHERE organization_id = $1 AND city = $2 AND price <= $3 …`.
- The values are sent as **parameters**, never pasted into the SQL text, so there is no SQL injection.
- `include` is a JOIN: each property comes with its first image, the cover.

```ts
async findOne(propertyId: string, organizationId: string){
    return this.prisma.properties.findFirst({
        where: { id: propertyId, organization_id: organizationId},   // id AND agency
        include: { property_images: { orderBy: { display_order: 'asc' } } },
    });
}
```
- `findFirst` (not `findUnique`) lets us add `organization_id` to the condition. Another agency's id simply finds nothing, so it returns `null`.

The city filter is **case-insensitive**: `?city=marrakech` also finds `Marrakech` (the AI assistant sends lowercase names).
```ts
if (query.city) where.city = { equals: query.city, mode: 'insensitive' };   // SQL: city ILIKE $1
```

```ts
async findCities(organizationId: string){
    const rows = await this.prisma.properties.findMany({
        where: { organization_id: organizationId },   // only my agency (archived included, for the Hidden tab)
        distinct: ['city'],                           // SELECT DISTINCT city
        select: { city: true },                       // only this column
        orderBy: { city: 'asc' },                     // A → Z
    });
    return rows.map((row) => row.city);               // [{ city: 'Rabat' }] → ['Rabat']
}
```
- The filter shows only cities where the agency **has** properties, so every option gives at least one result.

```ts
async update(dto, propertyId, organizationId){
    const { expected_updated_at, ...changes } = dto;                     // not a column
    const property = await this.findOne(propertyId, organizationId);   // 1) is it ours?
    if (!property) return null;                                          //    no → controller sends 404
    const where = { id: propertyId, organization_id: organizationId };
    if (expected_updated_at) {                                           // 2) optimistic lock
        const seen = new Date(expected_updated_at);
        where.updated_at = { gte: seen, lt: new Date(seen.getTime() + 1) };   // same millisecond
    }
    const result = await this.prisma.properties.updateMany({ where, data: { ...changes, updated_at: new Date() } });
    if (result.count === 0) throw new ConflictException('Someone else changed this property …');   // 409
    return this.prisma.properties.findFirst({ where: { id: propertyId, organization_id: organizationId } });
}
```
- **Why `expected_updated_at`?** Two users open the same edit form. A changes the price and saves; B changes the title and saves. B's form still holds the *old* price, so before this fix A's change was silently erased (a "lost update"). Now the form sends the `updated_at` it was loaded with. If the row changed since (A saved, or someone archived it), the `WHERE` finds nothing and B gets **409 Conflict** with a Reload button.
- **Why `updateMany` and not `findFirst` + `update`?** `updateMany` is **one** SQL `UPDATE … WHERE id = … AND updated_at = …`. Postgres locks the row while it writes, so with two saves at the same time only the first one matches; the second sees the new `updated_at` and matches 0 rows. Checking first and writing after would leave a gap between the two steps.
- Postgres keeps microseconds, JavaScript only milliseconds, so we accept the whole millisecond (`gte` / `lt`).
- The field is optional: the Restore button (`PATCH { status }`) and other modules still work without it.
- `findAll` also refuses `minPrice > maxPrice` with a 400 and a clear message (instead of an empty list).
- `create` does `{...dto, organization_id: organizationId}`. The agency is written **after** the spread, so the token's value always wins.
- `archive` is the same as `update`, with `data: { status: 'hidden' }`.

### 2.4 `property-images.service.ts`: files on disk

Constants:
```ts
export const UPLOAD_DIR = join(process.cwd(), 'uploads', 'properties');  // <backend>/uploads/properties
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;      // photos
export const MAX_PDF_SIZE = 10 * 1024 * 1024;       // PDFs
export const MAX_IMAGES_PER_PROPERTY = 10;
export const MAX_PDFS_PER_PROPERTY = 3;
export const SAFE_FILENAME = /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;     // regex: uuid + allowed extension
export const ONLY_PDFS = { image_url: { endsWith: '.pdf' } };           // Prisma filters to keep
export const ONLY_PHOTOS = { NOT: ONLY_PDFS };                          // photos and PDFs apart
```

**Magic bytes**
```ts
export function detectFileType(buffer: Buffer): 'jpg' | 'png' | 'webp' | 'pdf' | null {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
    if (buffer.subarray(0, 8).equals(PNG_SIGNATURE))                     return 'png';
    if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    if (buffer.toString('ascii', 0, 5) === '%PDF-')                      return 'pdf';
    return null;
}
```
- The file name (`cat.png`) and the `Content-Type` header come from the client and can lie. The first bytes of a real image are fixed signatures; this is exactly what the Unix `file` command checks.
- A `Buffer` is like an `unsigned char[]`.

**upload()**, step by step:
1. `if (!file)` → 400. The form field was missing.
2. `findProperty(propertyId, organizationId)` → `null` → the controller sends 404. The same agency check as everywhere.
3. `detectFileType` → `null` → 400. Not a real image or PDF.
4. Size: photo > 5 MB or PDF > 10 MB → 413.
5. `filename = randomUUID() + '.' + extension`. We never use the user's file name on disk (it could be `../../x` or contain strange characters).
6. `mkdir(..., { recursive: true })` (like `mkdir -p`), then `writeFile`.
7. **One transaction** (`prisma.$transaction(async (tx) => …)`):
   - `lockProperty(tx, propertyId)` = `SELECT id FROM properties WHERE id = … FOR UPDATE`. It **locks this property's row** until the transaction ends. A second upload (or delete) of the same property waits here; other properties are not blocked.
   - Count **of the same kind** (`ONLY_PHOTOS` or `ONLY_PDFS`): 10 photos or 3 PDFs max → 400.
   - `property_images.create({ image_url: filename, display_order: count })`: only the file name is saved (no URL). The first photo gets 0, which makes it the cover. PDFs have their own 0, 1, 2.
8. If anything in the transaction fails (limit reached, DB error), we `unlink` the file, so no orphan file stays on disk.

**Why the lock?** Without it, two uploads at the same time both counted "9 photos", both passed the check, and the property ended with 11 (in a test, 15 uploads at once gave 15 photos, several with the same `display_order`). With the lock, the second request counts *after* the first one has inserted. Test result: 15 uploads at once → 10 × 201 + 5 × 400, orders 0…9. Like a `pthread_mutex` per property, but held by the database.

**findFileName()**: used by the file route. Checks the property (agency), finds the image with `property_id` in the where, takes `basename(image_url)` (old rows saved `/properties/images/file/<name>`, new rows save `<name>`), and returns it only if it matches `SAFE_FILENAME`. Otherwise `null` → 404.

**PDFs in the same table.** There is no "document" table for files (`property_documents` holds text chunks for the AI). To avoid a schema change, a PDF is a `property_images` row named `<uuid>.pdf`. The extension we generated tells the type. The cover query uses `ONLY_PHOTOS`, so a PDF is never a cover. A cleaner `property_files` table is proposed in the team notes.

**remove()**: checks the property (agency), then, **in one transaction with the same row lock**, finds the image **with `property_id` in the where** (an image id from another property is not found), deletes the row and calls `renumber()`. After the transaction it deletes the file. `basename()` keeps only the file name part, so the path cannot leave the folder.

**renumber()**: reads the remaining images **of the same kind** (photos or PDFs) in order and sets `display_order` to 0, 1, 2… inside the same transaction, so a delete and an upload running at the same time can't mix their numbers. After the cover is deleted, the next image becomes the cover.

### 2.5 DTOs (`dto/`): validation of everything that comes in

A **DTO** (Data Transfer Object) is a class whose fields have validation decorators. TypeScript types disappear at runtime, so `price: number` alone would accept `"hello"`. The decorators (library *class-validator*) run **at runtime** inside the global `ValidationPipe`:

```ts
// main.ts (shared)
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
```
- `whitelist`: fields with no decorator are removed.
- `forbidNonWhitelisted`: …and their presence is a 400 error. So `{ "organization_id": "…" }` in a body is **refused**.

`create-property.dto.ts`
```ts
export const PROPERTY_TYPES = ['apartment', 'villa', 'house', 'riad', 'land', 'office'];
export const PROPERTY_STATUSES = ['available', 'reserved', 'sold', 'rented', 'hidden'];

@IsString() @IsNotEmpty() @MaxLength(255) @Matches(NOT_BLANK) title: string;  // 255 = VarChar(255); "   " refused
@IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() @Max(999999999999) price: number;  // Decimal(14,2)
@IsIn(PROPERTY_TYPES) property_type: string;                 // only known values
@IsOptional() @IsInt() @Min(0) @Max(100) bedrooms?: number;  // optional, whole number ≥ 0
```
- The `Max` / `MaxLength` values copy the database column sizes. Without them, a 300-character title would pass validation and then crash in Postgres (500 instead of 400).
- `status` is **not** in the create DTO: a new property is always `available` (the database default).
- `NOT_BLANK = /\S/`: `@IsNotEmpty()` alone accepts `"   "`. Title and country must have at least one non-space character.
- `maxDecimalPlaces: 2` (price, area): the columns keep 2 decimals; without it `100.555` was saved as `100.56` without telling the user.

**City: a fixed list** (`moroccan-cities.ts`, 90 cities, one spelling, no accents, A → Z)
```ts
@IsString()
@IsIn(MOROCCAN_CITIES, { message: 'city must be a Moroccan city from the list' })
city: string;
```
- **Why a fixed list?** With free text, the same city ends up written five ways: `Tanger`, `Tanja`, `tangier `, `Tangier`, `طنجة`. Then the City filter shows five options, searching for "Tangier" misses four of them, and statistics per city are wrong. A fixed list means **clean data**: one city = one value.
- **Why check it in the backend too, when the form already shows a `<select>`?** Never trust the client. Anyone can skip the form and send `POST /properties` with curl or Postman, with any city. The `<select>` is for comfort; `@IsIn` is the real rule. `"Tanja"` → **400**.
- The custom message replaces the default one (which would print all 90 cities). It starts with `city`, so the frontend shows it under the City field.
- The same list exists in the frontend (`moroccanCities.ts`). The two files say "keep in sync": if you add a city, add it in both.
- The country is fixed to "Morocco" in the form (read-only field).

`update-property.dto.ts` has the same rules, with everything optional, plus `status` (used for **restore**). It has two kinds of "optional":
```ts
// @IsOptional(): skip the checks if the value is undefined OR null  → for nullable columns
// skipIfMissing: skip only if the field is absent                   → for NOT NULL columns
const skipIfMissing = (field: string) => ValidateIf((body) => body[field] !== undefined);
@IsString() @IsNotEmpty() @MaxLength(255) @skipIfMissing('title') title?: string;
```
- `{ "bedrooms": null }` is accepted (it clears the value).
- `{ "title": null }` is refused (400). With `@IsOptional()` it would reach Postgres and crash, because `title` is NOT NULL.
- `expected_updated_at` (`@IsOptional() @IsISO8601()`): not a column, the version the edit form was loaded with (see `update()` in 2.3).

`query-property.dto.ts`
```ts
@IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPrice?: number;
```
- Everything in a URL is text. `@Type(() => Number)` (from *class-transformer*) converts `"100"` into `100` **before** validation.
- It extends `PaginationDto` (shared): `page ≥ 1`, `1 ≤ limit ≤ 100`. The limit cap stops someone from asking for a million rows.
- `city` has `@MaxLength(100)` (the column size); `listing_type` / `property_type` reuse the same lists as the create DTO.

### 2.6 Tests (`*.spec.ts`, Jest)

| File | What it proves |
|---|---|
| `dto/property-dtos.spec.ts` | Runs the same steps as `ValidationPipe` (`plainToInstance` + `validate` with whitelist). It checks required fields, numbers, allowed lists, sizes, `organization_id` refused, `null` rules, query string → number conversion, and the city list (every listed city passes; `Tanja`, `marrakech`, `Paris` fail; the real `ValidationPipe` answers 400 for `Tanja`). |
| `properties.service.spec.ts` | Replaces Prisma by a **fake in-memory database with two agencies**. It checks that the filters become the right `where` / `orderBy` / `skip` / `take`, and that agency A never sees, updates or archives agency B's property. `findCities` asks for the distinct cities of the agency only. |
| `properties.controller.spec.ts` | The controller uses the token's agency and turns `null` into 404. Every write route has `@ROLES('owner','moderator')`, and the real `AuthorizationGuard` refuses `staff`. `getCities` uses the token's agency and is declared before `getOne`. |
| `property-images.service.spec.ts` | Magic bytes, safe file names, the 10-image limit, the random name, cover = 0, and agency scoping on upload and delete. The property row is **locked before counting** (`$queryRaw … FOR UPDATE` is called before `count`), and a refused upload removes its file. File system calls are mocked (`jest.mock('fs/promises')`), so nothing is written. |
| `upload-error.filter.spec.ts` | A `MulterError` "Unexpected file field" becomes a 400 (not 500), "File too large" a 413, other errors go to Nest as usual. |

The service spec also checks the optimistic lock: the write is one `updateMany` filtered by id **and** agency (and by `updated_at` when `expected_updated_at` is sent), and 0 rows → `ConflictException` (409).

Run: `cd apps/backend && bun ./node_modules/jest/bin/jest.js src/properties`. There are 77 tests.
A **mock** is a fake object that records how it was called, like a stub function in C that counts its calls.

---

## 3. Frontend files (`apps/frontend/src/home/properties/`)

### 3.1 Shared pieces we use (not ours, but you must know them)

- **`lib/api.ts` → `apiFetch(path, options)`** is a wrapper around the browser's `fetch`:
  1. It adds `Authorization: Bearer <accessToken>`. The token is kept **in memory** (a JS variable), not in localStorage, so a script injected into the page can't read it from storage.
  2. If the answer is **401** (token expired after 15 minutes), it calls `/auth/refresh` once. That call uses the httpOnly refresh cookie. It then **retries** the same request with the new token.
  3. If the refresh also fails, it logs the user out.
- **`auth/AuthContext.tsx` → `useAuth()`** gives `{ user }`, loaded from `GET /users/me`. We read `user.role` from it.

### 3.2 `property.ts`: types and helpers (no JSX)

```ts
export type PropertyImage = { id: string; property_id: string; image_url: string; display_order: number };
export type Property = { id: string; price: string; area: string | null; …; property_images?: PropertyImage[] };
```
- `price` is a `string` because Prisma sends `Decimal` columns as text, to avoid float rounding. We call `Number(p.price)` to display it.

```ts
export const canManageProperties = (role: string | undefined) => role === "owner" || role === "moderator";
export const imagePath = (image) => `/properties/${image.property_id}/images/${image.id}/file`;  // protected path
export const isPdf = (file) => file.image_url.toLowerCase().endsWith(".pdf");                    // photo or PDF?
export const restoreProperty = async (id) => { PATCH { status: "available" } … return res.ok ? res.json() : null; };
```
- `imagePath` is shown with `<SecureImage>` (section 7), never with a plain `<img>`.
- Also in this file: `pickPhotos` / `checkPdf` (client-side checks), `uploadFile` (XMLHttpRequest with progress, section 7), `downloadFile` / `openFile` (PDFs, with the token).
- `canManageProperties` mirrors `@ROLES('owner','moderator')`. It **only hides buttons**. The real protection is the backend guard.

### 3.3 `Properties.tsx`: the catalogue

**State.** Each filter is a `useState` variable:
```ts
const [city, setCity] = useState("");             // value + function to change it
const [page, setPage] = useState(1);
const [showHidden, setShowHidden] = useState(false); // Active / Hidden tab
const { user } = useAuth();
const canManage = canManageProperties(user?.role);   // ?. = "if user is null, give undefined"
```

**Loading.** This is the project's pattern: `useEffect` plus an inner `async load()`.
```ts
useEffect(() => {
    const load = async () => {
        try {
            const params = new URLSearchParams();            // builds "?city=…&page=…"
            if (city) params.set("city", city);
            …
            if (showHidden) params.set("status", "hidden");
            const res = await apiFetch(`/properties?${params}`);
            if (!res.ok) throw new Error("Failed to load properties");
            const data = await res.json();
            setProperties(data);
            // Is there a next page? Ask for page+1 only if this page is full.
            …
        } catch { setError(true); … }
        setLoading(false);
    };
    load();
}, [city, listingType, sort, property_type, bedrooms, maxPrice, minPrice, page, retry, showHidden]);
```
- The array at the end lists the **dependencies**: React runs the effect again whenever one of them changes. Changing a filter reloads the list automatically.
- `load` is a separate async function because the effect function itself must not be `async` (React expects it to return nothing or a cleanup function).
- Every filter change also calls `setPage(1)`, because page 5 of a new filter may not exist.
- `retry` is a counter: the "Try again" button adds 1 to it, which re-runs the effect.
- **Old answers are ignored.** Typing `150000` in Min price starts 6 requests; the network can answer them in any order. The effect returns a cleanup `() => { ignore = true; }`: React calls it when the filters change, so an old request that answers late does nothing. This is the standard React pattern for fetching in an effect.
- **Min price > max price**: `priceError` shows "Min price must be lower than max price" under the filters, the inputs get a red border + `aria-invalid`, and no request is sent (the backend would answer 400).
- The Active / Hidden tabs have `aria-pressed`, so a screen reader says which one is selected.

**Card.** `PropertyCard` takes `p` (a property) and `onRestore` (optional):
```tsx
const cover = p.property_images?.[0];
{cover && <SecureImage src={imagePath(cover)} … />}     // "&&": draw only if cover exists
{onRestore && <button onClick={onRestore}>Restore</button>}
```
- `onRestore` is passed only on the Hidden tab and only to owner / moderator, so the button simply does not exist for others. It is **hidden, not disabled**.

**Role UI.**
```tsx
{canManage && <Link to="/properties/new">Add property</Link>}
{!canManage && <ViewOnlyBanner />}
```

**Restore from the list:** `handleRestore(id)` calls `restoreProperty`, shows a toast, then `setRetry(retry + 1)` to reload the list.

**City filter options** come from the backend, not from a hard-coded list:
```ts
const [cities, setCities] = useState<string[]>([]);
useEffect(() => {
    const loadCities = async () => {
        const res = await apiFetch("/properties/cities");     // my agency's cities, A → Z
        if (res.ok) setCities(await res.json());
    };
    loadCities();
}, [retry]);
// <option value="">All cities</option> then one <option> per city
```
Changing the city still calls `setPage(1)`, like every filter: page 3 of the old results may not exist in the new ones.

### 3.4 `PropertyDetail.tsx`: one property

- `const { id } = useParams();` reads `:id` from the URL `/properties/:id`.
- It loads with the same `useEffect` + `load()` pattern. A **404 or 400** gives the "This property isn't available" box. We don't say *why*; same idea as the backend.
- **`Gallery`**: a big photo plus thumbnails. `selected` is the index of the big photo; clicking a thumbnail calls `setSelected(index)`.
- **Archive**:
  ```ts
  const handleArchive = async () => {
      setBusy(true);                                                    // disables the modal buttons
      const res = await apiFetch(`/properties/${id}`, { method: "DELETE" });
      if (!res.ok) throw …;
      toast.success("Property archived"); navigate("/properties");       // back to the list
  };
  ```
  The **Archive** button only opens the `ConfirmModal` (`setConfirmOpen(true)`). The DELETE runs when the user clicks **Archive** inside the modal.
- **Restore** (status `hidden`): `restoreProperty(id)`, then `setProperty(restored)`, so the page redraws with the new status and no reload.
- Edit / Archive / Restore are drawn only when `canManage` is true.

### 3.5 `PropertyForm.tsx`: create **and** edit

One component, two URLs:
```ts
const { id } = useParams();
const isEdit = id !== undefined;     // /properties/new has no :id
```
In `App.tsx` the two routes use `key="new"` and `key="edit"`. React reuses a component when the same component appears at the same place. A different `key` forces a fresh one, so going from Edit to New gives an empty form.

**Controlled inputs**: the input shows `values.title` and every keystroke updates it.
```tsx
<input value={values.title} onChange={(e) => setField("title", e.target.value)} />
const setField = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));
```
- `{ ...prev, [name]: value }` means "copy the old object and replace one field". React state must be **replaced, not modified in place**, or React won't notice the change.
- All values are **strings** (inputs give strings). `toPayload()` converts them to numbers just before sending. An empty optional field becomes `null`.

**Validation, in two places:**
```ts
const validate = (v) => { if (!v.title.trim()) errors.title = "Title is required"; … if (Number(v.price) <= 0) … };
```
- This client check is only for a quick message. The backend DTO checks everything again: **never trust the browser**, because anyone can send requests with curl.
- Every field has the **same rule as the DTO**: title ≤ 255, address ≤ 255, description ≤ 5000, price > 0 and ≤ 999 999 999 999 with 2 decimals max, area > 0 and ≤ 99 999 999 with 2 decimals, bedrooms / bathrooms whole numbers 0–100, city from the list, type and listing type from their lists. The inputs also have `maxLength` / `max` and `aria-invalid`.
- **City** is a `<select>` filled from `MOROCCAN_CITIES` (`moroccanCities.ts`), and `validate` also checks `MOROCCAN_CITIES.includes(v.city)`. When editing an old property whose city is not in the list (e.g. `Tanja`), the select shows it as a disabled option "Tanja (not in the list)": the user sees the old value and must pick a real city before saving. **Country** is a read-only field: "Morocco".

**Submit:**
```ts
const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();                          // a <form> would otherwise reload the page
    const clientErrors = validate(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    const res = await apiFetch(isEdit ? `/properties/${id}` : "/properties", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(values)),
    });
    if (res.status === 400) { setErrors(errorsFromBackend((await res.json()).message)); return; }
    …
    navigate(`/properties/${saved.id}`);       // go to the detail page
};
```
- `errorsFromBackend`: Nest sends `message: ["price must be a positive number", …]`. class-validator messages start with the field name, so the first word tells which input the message belongs under.
- **When does a message go away?** `setField` clears the error of the field being changed, so "Price must be more than 0" disappears as soon as the price is edited (same for every field, and for backend 400 messages). When the user **leaves** a field, `handleBlur` checks that field again with the same `validate()` and shows its message if it's still wrong. There is one `onBlur` on the `<form>`: in React, blur events bubble from the inputs to the form, and each input has `name="price"`, `name="title"`… so `e.target` tells which field it was. The full check still runs on submit.
- **Edit mode sends `expected_updated_at`** (`loadedVersion` = the `updated_at` of the loaded property). A **409** means someone else saved or archived the property meanwhile: the form shows the message and a **Reload** button (`setReloadKey(k => k + 1)` re-runs the load effect with the new version). Nothing is overwritten.
- Staff who type `/properties/new` see `ViewOnlyBanner` instead of the form. Even if they forced a request, the backend would answer 403.

**Photos in the create form** (`PhotoPicker.tsx`)

On `/properties/new` the form has a "Photos" section. The user picks files, sees previews (first one = "Cover"), can remove some. Nothing is uploaded yet: `PhotoPicker` only keeps the list, which lives in `PropertyForm` (`newPhotos`) because the submit needs it.

On submit (create):
```ts
const res = await apiFetch("/properties", { method: "POST", … });   // 1. create the property
const saved: Property = await res.json();                           // 2. now we have saved.id
for (let i = 0; i < newPhotos.length; i++) {                        // 3. one request per file, in order
    const onProgress = (percent) => setUpload({ current: i + 1, total: newPhotos.length, fileName, percent });
    const result = await uploadFile(saved.id, file, accessToken, onProgress);   // % bar
    if (result.expired) { expired = true; failed = newPhotos.length - i; break; } // logged out: stop
    if (!result.image) failed++;
}
navigate(`/properties/${saved.id}`);                                 // 4. open the property
```
- **Why upload after creating?** The images endpoint is `POST /properties/:id/images`: it needs the property id, and the backend checks that this property exists and belongs to your agency. Before the POST there is no id, so there is nowhere to attach a photo.
- **Order**: files are sent one after the other (`await` inside the loop), so the first chosen photo gets `display_order` 0 and becomes the cover.
- **Errors**: if the POST fails with 400, we stop before step 3: the field errors are shown and the chosen photos stay in the form. If the property is created but some photos fail, we still open the property (it exists) and show a toast: "Property saved, 1 photo could not be uploaded. You can add it from Edit."
- **Session expired**: if the upload gets a 401 even after one token refresh, we stop and the toast says the session expired and how many photos are missing.
- The file checks (`pickPhotos`) and the upload request (`uploadFile`) live in `property.ts` and are shared with `PropertyImages`, so both pages apply the same rules.

### 3.6 `PropertyImages.tsx`: photos on the edit page

- `images` holds the photos already saved. `pending` holds files chosen but not uploaded yet, each with a **preview**.
- `URL.createObjectURL(file)` creates a temporary `blob:` URL so `<img>` can show a local file. That memory stays allocated until `URL.revokeObjectURL()` is called. We revoke when a preview is removed or uploaded, and all of them when the page is left (the `useEffect` cleanup), a bit like `free()` for previews.
- `pickPhotos` (in `property.ts`): type and 5 MB check, plus a room count (10 max), and makes the previews. Again, this is only for quick feedback.
- `uploadAll`: uploads the files **one by one** with `uploadFile` (in `property.ts`), with the `UploadProgress` bar ("Uploading photos 2/3 · name · 45%"). Each request carries one file as `FormData` with field `"file"`. We do **not** set `Content-Type`: the browser adds `multipart/form-data; boundary=…` itself. It stops at the first error.
- `deleteImage`: DELETE, then renumbers locally the same way the backend does, so the next photo shows the "Cover" badge.
- The `<input type="file">` is `sr-only` (invisible but still focusable), inside a `<label>` styled as a button with a `focus-within` ring. It used to be `hidden` (`display: none`), which the Tab key skips: keyboard users could not add photos. Same in `PhotoPicker` and `PropertyDocuments`.

### 3.6b `SecureImage.tsx`, `UploadProgress.tsx`, `PropertyDocuments.tsx`

- `SecureImage`: shows a protected photo (token → blob → object URL). Used by the cards, the gallery, the edit page and the create previews. See section 7.
- `UploadProgress`: "Uploading photos 2/3 · name" + a real percent bar.
- `PropertyDocuments` (edit page): add PDFs (checked by `checkPdf`, uploaded right away with the % bar) and delete them. `DocumentList` is the list (icon + Open + Download), also shown read-only on the detail page.

### 3.7 `ConfirmModal.tsx` and `ViewOnlyBanner.tsx`

- `ConfirmModal`: if `open` is false it returns `null` (draws nothing). Clicking the dark background cancels. `e.stopPropagation()` on the box stops a click inside from "bubbling" up to the background.
  Keyboard: when it opens, focus goes to **Cancel** (the safe choice); **Escape** closes it. The dialog has `aria-labelledby` / `aria-describedby`, so a screen reader reads its title and text.
- `ViewOnlyBanner`: a static message for staff.

### 3.7b `ui.ts`: shared classes, and the sidebar button

`pageClass` is the outer box of every Properties page (list, detail, form, and their loading / 404 / staff versions). It has `pt-16` (64 px on top) up to `xl`. Why: when the sidebar is collapsed, the teammates' layout shows a floating toggle button `fixed top-3.5 left-3.5` (36 × 36 px). With the old 16–32 px of padding, it covered "Back to property" and the page title on phones and tablets. We fixed it **in our pages** (one class in `ui.ts`) without touching the layout. From `xl` (1280 px) the content is centered far enough from the left edge, so the normal 32 px top padding comes back.

### 3.8 Routes in `App.tsx`

```tsx
<Route path="/properties" element={<Dashboard><Properties/></Dashboard>} />
<Route path="/properties/new" element={<Dashboard><PropertyForm key="new" /></Dashboard>} />
<Route path="/properties/:id" element={<Dashboard><PropertyDetail /></Dashboard>} />
<Route path="/properties/:id/edit" element={<Dashboard><PropertyForm key="edit" /></Dashboard>} />
```
- All are inside `<ProtectedRoute>`, which redirects to login when there is no user.
- React Router ranks a fixed segment (`new`) above a parameter (`:id`), so `/properties/new` never opens the detail page with `id = "new"`.

---

## 4. One request, end to end: "Restore" on the Hidden tab

1. **Browser**: the owner clicks **Restore** on a card.
2. **React** (`Properties.tsx`): `onRestore` → `handleRestore(p.id)` → `restoreProperty(id)`.
3. **apiFetch**: `PATCH http://localhost:3000/properties/<id>`, body `{"status":"available"}`, header `Authorization: Bearer eyJ…`.
4. **Nest `AuthenticationGuard`**: verifies the JWT signature with `ACCESS_TOKEN_SECRET`. Bad or expired → **401** (apiFetch refreshes and retries once). OK → `req.user = { sub, organizationId, role: 'owner' }`.
5. **`AuthorizationGuard`**: reads `@ROLES('owner','moderator')`. `'owner'` is in the list, so it continues (staff would get **403**).
6. **`ParseUUIDPipe`**: the id is a valid UUID, so it continues (otherwise **400**).
7. **`ValidationPipe` + `UpdatePropertyDto`**: `status` is in `PROPERTY_STATUSES`, and there are no unknown fields, so it continues (otherwise **400**).
8. **Controller** `update()` → `service.update(dto, id, req.user.organizationId)`.
9. **Service**: `findOne(id, orgId)` → `SELECT … WHERE id = $1 AND organization_id = $2`. Not found → `null` → controller **404**.
10. **Prisma** `updateMany` → `UPDATE properties SET status='available', updated_at=$3 WHERE id=$1 AND organization_id=$2` (Restore sends no `expected_updated_at`; the edit form does, and then `AND updated_at` is added → 409 if someone changed it meanwhile).
11. **Postgres** returns the row. Prisma gives a JS object, Nest sends it as JSON with **200**.
12. **React**: `res.ok` → toast "Property restored" → `setRetry(retry+1)` → the effect reloads the Hidden list, and the card is gone.

---

## 5. Every security check and why it exists

| Check | Where | Attack it stops |
|---|---|---|
| JWT verified on **every** route, files included | `AuthenticationGuard` | Anonymous access. A forged token (bad signature) is refused. |
| File route checks the agency of the property and the image's `property_id` | `findFileName` | IDOR: agency B opening agency A's photos or PDFs with a known URL. |
| `organization_id` taken from the token, never from the request | controller → service | Agency A reading or editing agency B's data by changing an id or a body field. |
| `organization_id` in **every** `where` (`findFirst`, `findMany`, image checks) | service, images service | Same as above, including through image ids. |
| **404, not 403**, for another agency's property | controller | Enumeration: with 403, an attacker could learn which ids exist in other agencies. |
| `@ROLES('owner','moderator')` + `AuthorizationGuard` on every write | controller | Staff (read-only) changing data with curl, even though the UI hides the buttons. |
| UI hides buttons for staff | React | Not security, just UX. The backend is the real check. |
| DTOs + `whitelist` + `forbidNonWhitelisted` | DTOs, `main.ts` | Bad types, values outside the lists, and extra fields like `organization_id` or `id` (mass assignment). |
| `MaxLength` / `Max` matching the DB columns | DTOs | Crashes (500) and huge values. |
| `@IsIn(MOROCCAN_CITIES)` on city | DTOs | Dirty data sent with curl (`Tanja`, typos), which would break the City filter. |
| `skipIfMissing` on NOT NULL columns | update DTO | `{ "title": null }` crashing the database. |
| `ParseUUIDPipe` | controller | Garbage ids reaching Postgres (it would throw on an invalid uuid). |
| `limit ≤ 100` | `PaginationDto` | Asking for every row at once (slow server). |
| Prisma parameters | Prisma | SQL injection. |
| Guards before Multer | Nest order | Staff or anonymous users making the server read a 10 MB upload. |
| 5 MB limit inside Multer | `FileInterceptor` | Filling the server's memory or disk. |
| Magic bytes check | `detectFileType` | An HTML/JS file renamed to `.png` or `.pdf` (stored XSS). |
| 5 MB photos / 10 MB PDFs, checked in the browser **and** on the server | `pickPhotos` / `checkPdf`, Multer + service | Huge files. The browser check is only for a quick message. |
| PDFs sent with `Content-Disposition: attachment` | serve route | A file being shown as a page on the API's address. |
| Random UUID file names | images service | Path tricks in file names, overwriting another file, guessing URLs. |
| File name read from the DB, `ParseUUIDPipe` on both ids, `SAFE_FILENAME` + `sendFile({ root })` + `basename()` | serve / delete | Path traversal (`../../.env`). |
| `X-Content-Type-Options: nosniff` | serve route | The browser "guessing" that a file is HTML. |
| 10 photos / 3 PDFs max | images service | Disk filling. |
| Archive instead of delete | service | Losing data by mistake. |
| Row lock (`SELECT … FOR UPDATE`) around count + insert / delete + renumber | images service | Two uploads at the same time going past 10 photos / 3 PDFs, or two photos with the same order. |
| Optimistic lock (`expected_updated_at` + one `updateMany`) | service + form | Two users editing at once: the second save would silently erase the first (409 instead). Saving a form opened before an archive. |
| `UploadErrorFilter` | upload route | A broken multipart form crashing with 500 (now 400 / 413). |

**Known limits** (say them before the evaluator does):
- PDFs are shown as "Document 1, 2…": the original file name and size are not stored (that needs the schema change proposed in the team notes).
- ~~Two uploads at exactly the same moment could both pass the "count < 10" check.~~ Fixed: the property row is locked during count + insert (section 2.4).
- nginx (team config) refuses bodies over 1 MB by default: until `client_max_body_size 11m;` is added, photos over 1 MB fail through `https://localhost:5173` (the backend itself accepts 5 MB / 10 MB). See the team notes.
- The UI reads the role from `/users/me` (the database), while the backend uses the role inside the JWT. If an owner changes someone's role, the backend sees it after the next token refresh (15 minutes at most).
- In Docker, `uploads/` lives inside the container. It needs a volume to survive a rebuild (see the team notes).

---

## 6. Fifteen likely evaluator questions

1. **How do you make sure an agency never sees another agency's properties?**
   Every Prisma query has `organization_id` in its `where`, and that value comes from the verified JWT (`req.user.organizationId`), never from the URL or body. The tests use a fake database with two agencies to prove it.

2. **Why 404 and not 403 for another agency's property?**
   A 403 would confirm that the id exists. With 404, "not yours" and "doesn't exist" look the same, so nothing leaks.

3. **What is a DTO, and why not just use TypeScript types?**
   TypeScript types are erased at compile time and check nothing at runtime. A DTO is a class whose decorators (class-validator) run at runtime inside `ValidationPipe` and refuse bad input with a 400.

4. **What happens if I send `organization_id` in the POST body?**
   `forbidNonWhitelisted` makes it a 400 ("property organization_id should not exist"). Even if it got through, the service writes the token's agency after the spread, so it would be overwritten.

5. **How do roles work?**
   `@ROLES('owner','moderator')` stores metadata on the method. `AuthorizationGuard` reads it with `Reflector` and compares it to `req.user.role` from the JWT, then answers 403 if the role is not listed. Read routes have no `@ROLES`, so staff can read.

6. **Hiding buttons for staff: is that security?**
   No, it is UX only. Anyone can call the API with curl. The backend guard is the security, and the tests check that the guard refuses staff on every write route.

7. **Why does DELETE not delete?**
   It is an archive (soft delete): `status = 'hidden'`. Leads, AI matches, visits and conversations reference the property: a real delete would fail on leads / matches (`NoAction`) or silently delete all visits (`Cascade`). With the archive, no data is lost, every link stays valid, and it can be restored with `PATCH { status: 'available' }`. The UI calls it "Archive", never "Delete".

8. **How do you validate an uploaded file?**
   Twice. In the browser (`pickPhotos` / `checkPdf`: type, size, count) for a quick message. On the server, for real: guards first (role, agency), Multer stops at 10 MB (413), then we read the first bytes (magic numbers) to know whether it is really JPG, PNG, WEBP or PDF (the name and the mimetype can lie), then 5 MB for photos, the per-property limits, then a random UUID file name.

9. **Who can open a photo or a PDF?**
   Only a logged-in user of the same agency. The route `GET /properties/:propertyId/images/:imageId/file` has `AuthenticationGuard` (401 without a token) and checks that the property is in `req.user.organizationId` (404 otherwise). Because `<img>` can't send a Bearer header, the frontend downloads the file with `apiFetch` and shows it through a `blob:` URL (`SecureImage`).

10. **How is the cover chosen?**
    The **photo** (never a PDF: `ONLY_PHOTOS`) with `display_order = 0`. The first upload gets 0. After a delete we renumber 0, 1, 2… in a transaction, so there is always a cover. The list query includes only `take: 1` image, ordered by `display_order`.

11. **How do filters and pagination work?**
    The query string is converted and validated by `QueryPropertyDto` (`@Type(() => Number)`). The service builds a Prisma `where` (`gte` / `lte` for the price range), an `orderBy`, and `skip = (page - 1) * limit`, `take = limit`. Postgres does the filtering, not the browser.

12. **What does `useEffect` do in `Properties.tsx`?**
    It runs `load()` after the component is drawn, and again whenever a value in its dependency array changes (a filter, the page, the tab). That is how changing a filter reloads the list.

13. **What is a controlled input?**
    The input's `value` comes from React state, and `onChange` updates that state. React is the single source of truth, so we can validate, reset or fill the form (edit mode) easily.

14. **How do backend errors appear under the right field?**
    Nest returns `{ message: [...] }` on 400. class-validator messages start with the field name, so `errorsFromBackend` uses the first word to place each message.

15. **What happens when the access token expires during a request?**
    `apiFetch` gets a 401, calls `/auth/refresh` (httpOnly cookie), stores the new access token, and retries the same request once. If the refresh fails, the user is logged out.

**Bonus questions:**
- *Why Prisma (ORM)?* Typed queries generated from `schema.prisma`, values always sent as parameters (no injection), and migrations. The only raw SQL in the slice is the row lock `` tx.$queryRaw`SELECT id FROM properties WHERE id = ${propertyId}::uuid FOR UPDATE` ``: a *tagged template*, so `${propertyId}` is still sent as a parameter, not pasted into the SQL. Prisma has no "lock this row" method, so this one line is raw.
- *Two users upload photos at the same time: can a property get 11 photos?* No. Count and insert run in one transaction that first locks the property row (`FOR UPDATE`); the second upload waits, then counts 10 and gets 400. Tested with 15 uploads at once: 10 accepted, 5 refused.
- *Two users edit the same property at the same time?* The form sends the `updated_at` it loaded; the backend writes with one `UPDATE … WHERE updated_at = that value`. The first save wins, the second gets 409 "Someone else changed this property…" with a Reload button. Nobody's change is silently lost. Same if the property was archived while the form was open.
- *Why `findFirst` and not `findUnique`?* `findUnique` only accepts unique columns (`id`). `findFirst` lets us add `organization_id` to the same condition.
- *Why a fixed list of cities, and why check it in the backend if the form already uses a `<select>`?* Clean data (one spelling per city, so filters and stats work), and never trust the client: curl skips the form, so `@IsIn` answers 400.
- *Why is `@Get('cities')` above `@Get(':propertyId')`?* Nest takes the first route that matches. `:propertyId` matches any word, so it would catch `cities` and `ParseUUIDPipe` would answer 400.
- *How do you test without a database?* We replace `PrismaService` with a fake object (dependency injection makes that easy) and check the arguments it receives.

---

## 7. The "File upload and management" module

### 7.1 Why files are not public any more
Before, photos were served by `GET /properties/images/file/<uuid>.png` with **no login**. The names were random, but a URL can leak (browser history, a copied link, a screenshot, a former employee). Anyone with the link could open it, from any agency or without an account. That is an **IDOR** (Insecure Direct Object Reference): knowing an object's reference is enough to access it, with no check of *who* asks.

Now the only way to get a file is `GET /properties/:propertyId/images/:imageId/file`:
1. `AuthenticationGuard` → no or bad token = **401**.
2. `ParseUUIDPipe` on both ids → `../` or garbage = **400**, before any query.
3. `findFileName(propertyId, imageId, req.user.organizationId)`: the property must be in **my** agency, and the image must belong to **that** property → otherwise **404** (same answer as "doesn't exist", so nothing leaks).
4. The file name comes from the **database row**, never from the URL, and is checked again with `SAFE_FILENAME`. `sendFile({ root: UPLOAD_DIR })` cannot leave the folder.

Tests: `properties.controller.spec.ts` ("Photo files: token + same agency") runs the real `AuthenticationGuard` with real JWTs: no token → 401, other agency → 404, same agency → file sent.

### 7.2 How `SecureImage` works (token → blob → object URL)
An `<img src>` request is made by the browser itself: we can't add `Authorization: Bearer …` to it. So:
```tsx
const res = await apiFetch(src);          // 1. our own request, WITH the token (and refresh on 401)
const blob = await res.blob();            // 2. the raw bytes of the image
const url = URL.createObjectURL(blob);    // 3. a local "blob:" URL, only valid in this tab
<img src={url} />                         // 4. now <img> can show it
return () => URL.revokeObjectURL(url);    // 5. cleanup when src changes / component leaves (like free())
```
- While loading: a grey pulsing box. On error: an "image off" icon.
- A `cancelled` flag ignores an answer that arrives after the component is gone (no state update on a dead component).
- If `src` is already a `blob:` URL (a local preview in the forms), it is shown as is.
- PDFs use the same idea: `downloadFile` (a hidden `<a download>` clicked by code) and `openFile` (a new tab opened **inside the click**, so it is not blocked as a pop-up, then pointed at the blob URL).

### 7.3 Why `XMLHttpRequest` for the progress bar
`fetch()` has no event for "how many bytes are sent so far". `XMLHttpRequest` has: `xhr.upload.onprogress` gives `loaded` and `total`, so `percent = loaded / total * 100`. We use it **only** for the upload request (`postWithProgress` in `property.ts`), with:
- the same `Authorization: Bearer <token>` header (token from `useAuth()`), and `withCredentials = true` like `apiFetch`;
- on **401**: one `refreshAccessToken()` and one retry (access tokens live 15 min); if it is still 401 → `"Your session expired…"`, the upload stops, nothing fails silently.

`UploadProgress` shows "Uploading photos 2/3 · house.jpg" and a bar with the real percent.

### 7.4 Server-side validation by content, not only by extension
The browser sends a name (`house.png`) and a mimetype (`image/png`): both are just text the client chose, so curl can lie. The server reads the **first bytes** of the file (magic numbers): JPG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WEBP `RIFF....WEBP`, PDF `%PDF-`. An HTML/JS file renamed to `.png` or `.pdf` is refused (400). The saved file gets **our** extension (from the bytes) and a random UUID name, so the extension on disk is always true.
The browser check (`pickPhotos`, `checkPdf`) is only for a fast message; the server check is the real one.

### 7.5 File upload module checklist

| Subject point | Where in the code |
|---|---|
| Multiple file types (images, documents) | Photos JPG/PNG/WEBP + PDF documents: `detectFileType` (backend), `PropertyImages` / `PhotoPicker` (photos), `PropertyDocuments` (PDFs) |
| Client-side validation (type, size, format) | `pickPhotos` (type, 5 MB, 10 max) and `checkPdf` (PDF, 10 MB, 3 max) in `property.ts`; `accept=` on the inputs |
| Server-side validation (type, size, format) | Multer 10 MB limit (413), `detectFileType` magic bytes (400), 5 MB for photos (413), 10 photos / 3 PDFs per property (400) in `property-images.service.ts` |
| Secure storage with access control | Random UUID names outside any public folder; `GET /properties/:propertyId/images/:imageId/file` with `AuthenticationGuard` + agency check (`findFileName`); `@ROLES('owner','moderator')` for upload / delete; tests in `properties.controller.spec.ts` |
| File preview | Photos: `SecureImage` (saved photos) and `blob:` previews before upload; PDFs: icon + "Open" in the browser's PDF viewer (`openFile`) |
| Progress indicators | `uploadFile` (`XMLHttpRequest` + `xhr.upload.onprogress`) + `UploadProgress` ("Uploading photos 2/3" + %), on the create form, the edit photos and the edit PDFs |
| Delete uploaded files | `DELETE /properties/:propertyId/images/:imageId` (row + file on disk, renumber); trash buttons in `PropertyImages` and `PropertyDocuments` |

