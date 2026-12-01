import type { ReactNode } from "react";
import { cardClass } from "./ui";

// Empty / error / not-found box, same layout as the "Select a visit"
// placeholder of the Booking page: icon, title, short text, optional action.
export const StateCard = ({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) => (
    <div className={`${cardClass} flex flex-col items-center py-12 text-center sm:py-16`}>
        <div className="text-blue-500">{icon}</div>
        <h2 className="mt-3 font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>
        {children && <div className="mt-5">{children}</div>}
    </div>
);
