// Shown to "staff" users instead of the Add / Edit / Archive buttons.
export const ViewOnlyBanner = () => (
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        <span className="font-semibold">View only.</span> Your role can browse listings but not change them.
    </p>
);
