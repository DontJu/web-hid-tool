import { useRef } from "react";

interface ResizeHandleProps {
  label: string;
  controls: string;
  orientation: "horizontal" | "vertical";
  reverse?: boolean;
  min: number;
  max: number;
  value: number;
  onResize: (pixels: number, commit: boolean) => void;
  onReset: () => void;
}

export default function ResizeHandle({
  label,
  controls,
  orientation,
  reverse = false,
  min,
  max,
  value,
  onResize,
  onReset,
}: ResizeHandleProps) {
  const drag = useRef<{ origin: number; size: number; latest: number } | null>(null);
  const vertical = orientation === "vertical";
  const sign = reverse ? -1 : 1;
  const clamp = (pixels: number) => Math.min(max, Math.max(min, pixels));

  return (
    <div
      className="resize-handle"
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-controls={controls}
      aria-orientation={orientation}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={Math.round(value) + " pixels"}
      title={label + " · Double-click to reset"}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          origin: vertical ? event.clientX : event.clientY,
          size: value,
          latest: value,
        };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const delta = (vertical ? event.clientX : event.clientY) - start.origin;
        start.latest = clamp(start.size + sign * delta);
        onResize(start.latest, false);
      }}
      onLostPointerCapture={() => {
        const start = drag.current;
        drag.current = null;
        if (start && start.latest !== start.size) onResize(start.latest, true);
      }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const forward = vertical ? "ArrowRight" : "ArrowDown";
        const backward = vertical ? "ArrowLeft" : "ArrowUp";
        switch (event.key) {
          case forward:
            onResize(clamp(value + sign * 20), true);
            break;
          case backward:
            onResize(clamp(value - sign * 20), true);
            break;
          case "Home":
            onResize(min, true);
            break;
          case "End":
            onResize(max, true);
            break;
          case "Enter":
            onReset();
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
    />
  );
}
