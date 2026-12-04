// Tailwind classes shared by the Properties pages.
// They copy the look of the teammates' pages (Organization settings, CRM,
// Profile, Booking) so the Properties slice looks like the rest of the app.

// Page: grey background + centered content (same as Organization settings)
// pt-16 (64 px on top): when the sidebar is collapsed, the layout shows a floating
// toggle button fixed at the top-left (36 px, 14 px from the corner). Without this space
// it covers "Back to property" / the page title. From xl (1280 px) our centered
// content starts right of the button, so the normal padding is enough again.
export const pageClass = "min-h-screen min-w-0 bg-slate-100 px-4 pb-4 pt-16 sm:px-6 sm:pb-6 lg:px-8 lg:pb-8 xl:pt-8";
export const pageInnerClass = "mx-auto w-full max-w-6xl";
// Narrower column for forms (Profile uses a narrow centered column too)
export const pageNarrowClass = "mx-auto w-full max-w-3xl";

// Page title + subtitle
export const titleClass = "text-2xl font-bold text-slate-900 sm:text-3xl";
export const subtitleClass = "mt-1 text-sm text-slate-500";

// White card / panel
export const cardClass = "rounded-2xl bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6";
// Title inside a card + small text under it
export const cardTitleClass = "font-semibold text-slate-900";
export const cardNoteClass = "mt-1 text-xs text-slate-500";

// Buttons
export const btnPrimaryClass =
    "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
export const btnSecondaryClass =
    "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";
export const btnDangerClass =
    "inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-5 py-2.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60";

// Inputs / selects / labels (same as AddMemberModal and Profile)
export const inputClass = (hasError = false) =>
    `w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:outline-none focus:ring-2 ${
        hasError
            ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
            : "border-slate-300 focus:border-blue-600 focus:ring-blue-600/20"
    }`;
export const labelClass = "mb-1.5 block text-sm font-medium text-slate-700";
export const fieldErrorClass = "mt-1.5 text-xs text-red-600";

// Badges (pills)
export const badgeClass = "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold";

// Messages
export const errorBoxClass = "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700";
export const backLinkClass = "inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-900";
