import { Link } from "@tanstack/react-router";
import { CircleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import { createCallable } from "react-call";

import { FormActions, FormDialog } from "@/components/form-dialog.tsx";
import { Alert, AlertDescription } from "@/components/ui/alert.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { ScanFileDropZone } from "@/features/imports/components/scan-file-drop-zone.tsx";
import { useIngestionLifecycle } from "@/features/imports/hooks/use-ingestion-lifecycle.ts";
import {
  SCANNER_SOURCE_ORDER,
  formatScannerSource,
} from "@/features/imports/lib/scanner-source.ts";

import type { ImportScanError } from "@/features/imports/lib/import-scan.ts";
import type { ScannerSource } from "@exposurenexus/contracts/model/observation";
import type { PropsWithCall } from "react-call";

/**
 * Uploads one scan file and resolves to the new ingestion's id, or to `null` when cancelled.
 * Cancel stays enabled during the upload and aborts it; Escape and backdrop clicks don't.
 */
export const ImportScanDialog = ({ call }: PropsWithCall<object, string | null, object>) => {
  const ingestionLifecycle = useIngestionLifecycle();
  const [source, setSource] = useState<ScannerSource | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<ImportScanError | null>(null);
  const abortController = useRef<AbortController | null>(null);
  const sourceId = useId();
  const fileId = useId();

  const sourceInvalid = showFieldErrors && source === null;
  const fileInvalid = showFieldErrors && file === null;

  const cancel = () => {
    abortController.current?.abort();
    call.end(null);
  };

  const submit = async () => {
    if (source === null || file === null) {
      setShowFieldErrors(true);
      return;
    }
    const controller = new AbortController();
    abortController.current = controller;
    setFailure(null);
    setSubmitting(true);
    const result = await ingestionLifecycle.importScan({ source, file }, controller.signal);
    abortController.current = null;
    setSubmitting(false);
    if (result.status === "submitted") call.end(result.ingestionId);
    if (result.status === "failed") setFailure(result.error);
  };

  return (
    <FormDialog
      title="Import scan"
      open={!call.ended}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
      submitting={submitting}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-6"
      >
        <FieldGroup>
          <Field data-invalid={sourceInvalid}>
            <FieldLabel htmlFor={sourceId}>Scanner</FieldLabel>
            <Select value={source} onValueChange={setSource} disabled={submitting}>
              <SelectTrigger id={sourceId} className="w-full" aria-invalid={sourceInvalid}>
                <SelectValue placeholder="Choose a scanner">
                  {source === null ? null : formatScannerSource(source)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {SCANNER_SOURCE_ORDER.map((scanner) => (
                    <SelectItem key={scanner} value={scanner}>
                      {formatScannerSource(scanner)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {sourceInvalid && <FieldError>Choose the scanner that wrote the file.</FieldError>}
          </Field>
          <Field data-invalid={fileInvalid}>
            <FieldLabel htmlFor={fileId}>File</FieldLabel>
            <ScanFileDropZone
              id={fileId}
              file={file}
              onFileChange={setFile}
              invalid={fileInvalid}
              disabled={submitting}
            />
            {fileInvalid && <FieldError>Choose a file to import.</FieldError>}
          </Field>
        </FieldGroup>
        {failure && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>
              {failure.kind === "message" ? (
                failure.message
              ) : (
                <>
                  The upload may or may not have gone through. Check{" "}
                  <Link
                    to="/imports"
                    search={{ selected: undefined }}
                    onClick={() => call.end(null)}
                  >
                    Imports
                  </Link>{" "}
                  before trying again, since importing the same file twice duplicates its results.
                </>
              )}
            </AlertDescription>
          </Alert>
        )}
        <FormActions>
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Spinner />}
            {submitting ? "Uploading…" : "Import scan"}
          </Button>
        </FormActions>
      </form>
    </FormDialog>
  );
};

// needed because of hot reload issues with react-call: https://github.com/desko27/react-call/issues/31
const callable = createCallable(((props) => (
  <ImportScanDialog {...props} />
)) as typeof ImportScanDialog);
ImportScanDialog.call = callable.call;
ImportScanDialog.Root = callable.Root;
ImportScanDialog.callable = callable;
