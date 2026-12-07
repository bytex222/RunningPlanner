"use client";

import { useEffect } from "react";
import { CloseIcon } from "@/components/icons";

const SHORTCUTS: [string, string][] = [
  ["Click map", "Add a point"],
  ["Drag point", "Move a point (drop on the red bin to delete)"],
  ["Drag line", "Insert a point"],
  ["Ctrl + Del", "Clear route"],
  ["Z", "Undo"],
  ["Y", "Redo"],
  ["V", "Reverse route"],
  ["R", "Next routing mode"],
  ["F", "Fit route to screen"],
  ["E", "Toggle elevation profile"],
  ["L", "Show your location"],
  ["A", "Share route"],
  [".", "Open menu"],
  ["+ / −", "Zoom in / out"],
];

/** Modal styled after the reference's .Modal (white, radius 5px, shadow-24) with ShortcutKey chips. */
export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[50] flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="relative flex max-h-full w-[600px] max-w-full flex-col overflow-y-auto rounded-[5px] bg-white p-6 shadow-[0_11px_15px_-7px_rgba(0,0,0,0.2),0_24px_38px_3px_rgba(0,0,0,0.14),0_9px_46px_8px_rgba(0,0,0,0.12)]"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="ctrl-btn ctrl-btn--square absolute top-3 right-3 rounded-full"
        >
          <CloseIcon />
        </button>
        <h2 id="shortcuts-title" className="mt-0 mb-4 text-xl font-medium">
          Keyboard shortcuts
        </h2>
        <table className="w-full border-collapse text-sm text-[rgba(0,0,0,0.7)]">
          <tbody>
            {SHORTCUTS.map(([k, d]) => (
              <tr key={k} className="border-t border-[rgba(0,0,0,0.12)] first:border-t-0">
                <td className="py-1.5 pr-4 whitespace-nowrap">
                  <kbd className="inline-block rounded-[3px] border border-[hsl(213,11%,84%)] border-b-[hsl(213,11%,80%)] bg-[#f9fafb] px-[5px] py-[3px] align-middle font-mono text-xs leading-[11px] font-semibold shadow-[inset_0_-1px_#c6cbd2]">
                    {k}
                  </kbd>
                </td>
                <td className="py-1.5">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
