import { FileText, UploadCloud } from "lucide-react";
import { useState } from "react";

import { FieldDescription } from "@/components/ui/field.tsx";
import { formatFileSize } from "@/features/imports/lib/ingestion.ts";
import { cn } from "@/lib/utils.ts";

import type { ChangeEvent, DragEvent } from "react";

interface ScanFileDropZoneProps {
  id: string;
  file: File | null;
  onFileChange: (file: File) => void;
  invalid?: boolean;
  disabled?: boolean;
}

/**
 * Picks one scan file, by click or by drag and drop. The chosen file shows with its name and size;
 * choosing or dropping another replaces it. Dropping several keeps the first and says so.
 */
export function ScanFileDropZone({
  id,
  file,
  onFileChange,
  invalid = false,
  disabled = false,
}: ScanFileDropZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [droppedSeveral, setDroppedSeveral] = useState(false);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0];
    // Clearing the value lets the same file be chosen again after a replacement.
    event.target.value = "";
    if (!nextFile) return;
    setDroppedSeveral(false);
    onFileChange(nextFile);
  };

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    if (disabled || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const { files } = event.dataTransfer;
    const first = files.item(0);
    if (!first) return;
    setDroppedSeveral(files.length > 1);
    onFileChange(first);
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        id={id}
        type="file"
        className="sr-only"
        onChange={handleChange}
        disabled={disabled}
        aria-invalid={invalid}
      />
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Dropping is a pointer shortcut; the file input this label opens carries keyboard access. */}
      <label
        htmlFor={id}
        data-dragging={dragging || undefined}
        data-invalid={invalid || undefined}
        onDragOver={handleDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted px-6 py-8 text-center transition-colors duration-100 hover:border-border-strong hover:bg-accent",
          "data-dragging:border-primary data-dragging:bg-primary/5 data-invalid:border-destructive",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <UploadCloud className="size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden />
        <span className="text-sm font-medium text-foreground-secondary">
          {file ? "Drop or choose another file" : "Drop a scan file or choose one"}
        </span>
      </label>
      {file && (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <FileText
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            strokeWidth={1.5}
            aria-hidden
          />
          <div className="min-w-0">
            <div className="text-sm font-medium break-all text-foreground">{file.name}</div>
            <div className="text-13 text-muted-foreground">{formatFileSize(file.size)}</div>
          </div>
        </div>
      )}
      {droppedSeveral && (
        <FieldDescription>
          Only the first file was kept. Import one file at a time.
        </FieldDescription>
      )}
    </div>
  );
}
