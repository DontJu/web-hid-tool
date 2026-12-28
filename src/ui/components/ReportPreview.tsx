import { useSplitSize } from "../useSplitSize";
import ResizeHandle from "./ResizeHandle";
import { CopyBytes } from "./Controls";

export default function ReportPreview({
  value,
  count,
  error,
  available,
  valid,
}: {
  value: string;
  count: number;
  error: string;
  available: number;
  valid: boolean;
}) {
  const preference = useSplitSize("hid-preview-height", 100);
  // Reserve the input, divider and preview padding inside this editor only.
  const maxHeight = Math.max(40, Math.floor(available) - 60 - 16 - 20);
  const height = Math.max(40, Math.min(preference.size, maxHeight));

  return (
    <>
      <ResizeHandle
        label="Resize preview"
        controls="report-preview"
        orientation="horizontal"
        reverse
        min={40}
        max={maxHeight}
        value={height}
        onResize={preference.update}
        onReset={preference.reset}
      />
      <div className="preview-row">
        <div className="preview-label">
          <span id="preview-title">Preview</span>
          <span className="bytes">{error ? "—" : count + (count === 1 ? " byte" : " bytes")}</span>
        </div>
        <div
          id="report-preview"
          className="preview"
          role="region"
          aria-labelledby="preview-title"
          tabIndex={0}
          style={{ height }}
        >
          {error ? (
            <span id="payload-error" role="alert">
              {error}
            </span>
          ) : (
            value || "—"
          )}
        </div>
        <CopyBytes label="Copy preview" value={valid ? value : undefined} />
      </div>
    </>
  );
}
