import { FilePlus } from "lucide-react";
import type { ChangeEvent } from "react";
import { btnSecondaryClass } from "../home/properties/ui";

type Props = {
  label: string;
  accept: string;
  disabled: boolean;
  multiple?: boolean;
  onSelect: (files: File[]) => void;
};

export function DocumentUploadButton({ label, accept, disabled, multiple, onSelect }: Props) {
  function select(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (files.length) onSelect(files);
  }

  return (
    <label className={`${btnSecondaryClass} ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} focus-within:ring-2 focus-within:ring-blue-600/40`}>
      <FilePlus size={16} aria-hidden="true" />
      {label}
      <input type="file" accept={accept} multiple={multiple} disabled={disabled} onChange={select} className="sr-only" />
    </label>
  );
}
