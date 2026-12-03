// A drag handle between two panels.

import { useRef } from "react";

export function Splitter({
  direction,
  onResize,
  label,
}: {
  /** "vertical": a vertical bar that resizes widths; "horizontal": heights. */
  direction: "vertical" | "horizontal";
  /** Called with the pointer movement since the drag started (px). */
  onResize(delta: number, done: boolean): void;
  label: string;
}) {
  const start = useRef<number | null>(null);
  const axis = (e: { clientX: number; clientY: number }) => (direction === "vertical" ? e.clientX : e.clientY);
  return (
    <div
      className={`splitter ${direction}`}
      role="separator"
      aria-orientation={direction}
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = axis(e);
        document.body.classList.add("resizing");
      }}
      onPointerMove={(e) => {
        if (start.current !== null) onResize(axis(e) - start.current, false);
      }}
      onPointerUp={(e) => {
        if (start.current === null) return;
        onResize(axis(e) - start.current, true);
        start.current = null;
        document.body.classList.remove("resizing");
      }}
      onPointerCancel={() => {
        start.current = null;
        document.body.classList.remove("resizing");
      }}
    />
  );
}
