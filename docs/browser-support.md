# Browser support

The app targets the latest stable **Google Chrome** (required by the subject), plus **Mozilla Firefox** and **Microsoft Edge**.

| Browser | Engine | Version tested | Result |
|---|---|---|---|
| Google Chrome | Blink (Chromium) | 158.0.8127.36 | All pages and flows work, no JavaScript errors |
| Mozilla Firefox | Gecko | 159.0 | All pages and flows work, no JavaScript errors |
| Microsoft Edge | Blink (Chromium) | 158.0.4370.61 | All pages and flows work, no JavaScript errors |

## How we tested

An automated Playwright run drives the three browsers through the same steps against the Docker stack (`https://localhost:5173`), on a desktop window (1440 × 900) and a phone-sized window (390 × 844). It:

- opens every page: landing, login, sign-up, forgot password, privacy policy, terms of service, 404, CRM dashboard, booking, availability, properties (list, new, detail, edit), AI knowledge, WhatsApp, organization, profile and change password;
- logs in through the login form;
- uses the custom widgets: dropdown lists (slot duration, booking status filter, property city filter), the time picker, the calendar date picker in **Schedule New Visit**, a visit on the week calendar and its details panel, **Save Schedule**, and the empty property form showing field errors;
- records, on each page, JavaScript exceptions, errors and warnings logged by the code, failed network requests, and horizontal scrolling.

The test creates a throwaway agency with a property, a lead, working hours and a visit, then deletes the agency.

| Check | Chrome | Firefox | Edge |
|---|---|---|---|
| 19 pages load and render, desktop and phone | ✅ | ✅ | ✅ |
| Login form | ✅ | ✅ | ✅ |
| Dropdown lists, time picker, date picker | ✅ | ✅ | ✅ |
| Week calendar shows the visit, details panel opens | ✅ | ✅ | ✅ |
| Save schedule, property form validation | ✅ | ✅ | ✅ |
| JavaScript exceptions | none | none | none |
| JavaScript `console.error` / `console.warn` | none | none | none |
| Horizontal scrolling | none | none | none |

## Browser-specific limitations

- **Network message on public pages (Chrome and Edge).** On pages viewed while logged out, the app asks `POST /api/auth/refresh` whether a session exists and gets `401`. Chromium browsers log every failed request in the console (`Failed to load resource: … 401`); Firefox does not. This is the browser reporting an HTTP status, not a JavaScript error: the app handles the `401` and shows the page normally.
- **Date and time inputs.** The app uses its own date picker, time picker and dropdowns instead of the browser's built-in ones, so they look and behave the same in every browser.
- **Self-signed certificate.** Each browser shows its own warning page for the local HTTPS certificate on first visit; accept it once.
