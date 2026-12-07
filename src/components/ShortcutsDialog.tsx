"use client";

import { Fragment, type ReactNode } from "react";
import Modal from "@/components/Modal";
import { KeyDownIcon, KeyLeftIcon, KeyRightIcon, KeyUpIcon } from "@/components/icons";

/** Reference .ShortcutKey chip. */
function K({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <kbd
      aria-label={label}
      className="inline-block rounded-[3px] border border-[#c6cbd2] bg-[#f9fafb] px-[5px] py-[3px] align-baseline font-mono text-[12px] leading-[11px] font-semibold text-black shadow-[inset_0_-1px_0_0_#c6cbd2] [&_svg]:m-[-2px] [&_svg]:text-[12px]"
    >
      {children}
    </kbd>
  );
}

const L = () => <K label="Left arrow"><KeyLeftIcon /></K>;
const R = () => <K label="Right arrow"><KeyRightIcon /></K>;
const U = () => <K label="Up arrow"><KeyUpIcon /></K>;
const D = () => <K label="Down arrow"><KeyDownIcon /></K>;
const ARROWS = (
  <>
    <L /> <R /> <U /> <D />
  </>
);

type Row = [string, ReactNode];

const EVERYWHERE: Row[] = [
  ["Search", <K key="k">/</K>],
  ["Undo", <K key="k">z</K>],
  ["Redo", <K key="k">y</K>],
  ["Reverse Route", <K key="k">v</K>],
  ["Toggle out and back", <K key="k">o</K>],
  ["Fit route to screen", <K key="k">f</K>],
  ["Remove last point", <K key="k">Del</K>],
  ["Clear route", <Fragment key="k"><K>Ctrl</K> + <K>Del</K></Fragment>],
  ["Show location on map", <K key="k">l</K>],
  ["Track position as route", <K key="k">t</K>],
  ["Add point at your location", <K key="k">w</K>],
  ["Toggle units (mi/km)", <K key="k">u</K>],
  ["Toggle distance markers", <K key="k">d</K>],
  ["Toggle routing mode", <K key="k">r</K>],
  ["Toggle map style", <K key="k">s</K>],
  ["Share route", <K key="k">a</K>],
  ["Export as GPX", <K key="k">g</K>],
  ["Print / save image", <Fragment key="k"><K>p</K> or <K>Ctrl</K> + <K>p</K></Fragment>],
  ["Show menu", <K key="k">.</K>],
  ["Show help", <K key="k">h</K>],
  ["Show keyboard shortcuts", <K key="k">?</K>],
];

const MAP: Row[] = [
  ["Focus on map", <K key="k">m</K>],
  ["Add point", <Fragment key="k"><K>Space</K> or <K>Enter</K></Fragment>],
  ["Add straight line", <Fragment key="k"><K>Ctrl</K> + <K>Space</K> or <K>Enter</K></Fragment>],
  ["Pan map", <Fragment key="k">{ARROWS}</Fragment>],
  ["Nudge map", <Fragment key="k"><K>Shift</K> + {ARROWS}</Fragment>],
  ["Zoom in", <K key="k">+</K>],
  ["Zoom out", <K key="k">-</K>],
];

const PROFILE: Row[] = [
  ["Open/focus on profile", <K key="k">e</K>],
  ["Move cursor", <Fragment key="k"><L /> <R /></Fragment>],
  ["Jump to start", <K key="k">Home</K>],
  ["Jump to end", <K key="k">End</K>],
  ["Hide", <K key="k">Esc</K>],
];

function Section({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div className="shadow-1 m-3 rounded-[4px] text-[14px] leading-[21px]">
      <div className="flex px-4 py-1.5 text-[20px] leading-[30px] font-medium">{title}</div>
      {rows.map(([label, keys]) => (
        <div key={label} className="flex items-center justify-between border-t border-[#e6e6e6] px-4 py-1.5">
          <div>{label}</div>
          <div className="ml-4 whitespace-nowrap">{keys}</div>
        </div>
      ))}
    </div>
  );
}

export default function ShortcutsDialog({
  open,
  onClose,
  onHelp,
}: {
  open: boolean;
  onClose: () => void;
  onHelp?: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" width={700}>
      <div className="mx-[-12px] mt-[-10px] mb-3 flex flex-wrap">
        <div className="mb-[-12px] min-w-0 flex-[0_1_291px]">
          <Section title="Everywhere" rows={EVERYWHERE} />
        </div>
        <div className="min-w-0 flex-[1_1_330px]">
          <Section title="Map" rows={MAP} />
          <Section title="Elevation profile" rows={PROFILE} />
        </div>
      </div>
      <p className="m-0 mb-4">
        <button
          type="button"
          onClick={onHelp}
          className="cursor-pointer border-0 bg-transparent p-0 text-[#2196f3] [font:inherit] hover:underline"
        >
          Learn more
        </button>{" "}
        about using Running Planner with just a keyboard.
      </p>
    </Modal>
  );
}
