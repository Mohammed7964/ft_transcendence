import { Eye } from "lucide-react";

// Shown to "staff" users instead of the Add / Edit / Archive buttons.
export const ViewOnlyBanner = () => (
    <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <Eye size={16} className="mt-0.5 shrink-0" />
        <span>
            <span className="font-semibold">View only.</span> Your role can browse listings but not change them.
        </span>
    </p>
);
