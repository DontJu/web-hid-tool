import type { CSSProperties, ReactNode } from "react";
import { usePaneBounds, useSplitSize } from "../useSplitSize";
import ResizeHandle from "./ResizeHandle";

const gripSize = 16;

function splitAxis(
  preference: ReturnType<typeof useSplitSize>,
  extent: number,
  receiveMin: number,
  sendMin: number,
) {
  const available = Math.max(receiveMin + sendMin, extent - gripSize);
  const maximum = available - sendMin;
  const ratio = Math.min(1, preference.size);
  const preferred = `(100% - ${gripSize}px) * ${ratio}`;
  return {
    tracks: `clamp(${receiveMin}px, ${preferred}, 100% - ${sendMin + gripSize}px) ${gripSize}px minmax(0, 1fr)`,
    handle: {
      label: "Resize receive and send",
      controls: "receive-panel send-panel",
      min: receiveMin,
      max: maximum,
      value: Math.min(maximum, Math.max(receiveMin, ratio * available)),
      onResize: (size: number, commit: boolean) => preference.update(size / available, commit),
      onReset: preference.reset,
    },
  };
}

export default function ConsoleSplit({ children }: { children: [ReactNode, ReactNode] }) {
  const bounds = usePaneBounds();
  const rowSize = useSplitSize("hid-receive-row-ratio", 0.46);
  const columnSize = useSplitSize("hid-receive-column-ratio", 0.59);
  // CSS chooses the tracks immediately on resize. The observer only supplies
  // pixel bounds for dragging and keyboard steps, never the layout itself.
  const wide = splitAxis(rowSize, bounds.height, 186, 290);
  const medium = splitAxis(rowSize, bounds.height, 206, 322);
  const narrow = splitAxis(rowSize, bounds.height, 206, 432);
  const rows = bounds.width < 500 ? narrow : bounds.width < 700 ? medium : wide;
  const columns = splitAxis(columnSize, bounds.width, 340, 360);

  // CSS swaps the tracks and the active handle together, even during rapid viewport changes.
  return (
    <div
      className="console-grid"
      ref={bounds.ref}
      style={
        {
          "--wide-rows": wide.tracks,
          "--medium-rows": medium.tracks,
          "--narrow-rows": narrow.tracks,
          "--split-columns": columns.tracks,
        } as CSSProperties
      }
    >
      {children[0]}
      <ResizeHandle orientation="horizontal" {...rows.handle} />
      <ResizeHandle orientation="vertical" {...columns.handle} />
      {children[1]}
    </div>
  );
}
