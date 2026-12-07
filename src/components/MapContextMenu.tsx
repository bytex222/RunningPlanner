"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type SVGProps } from "react";
import type { RoutingMode } from "@/types/route";
import type { MapContextEvent } from "@/components/MapView";
import {
  CheckIcon,
  CopyIcon,
  DeleteIcon,
  DownloadIcon,
  FollowRoadsIcon,
  MidpointIcon,
  StraightToIcon,
} from "@/components/icons";

/**
 * Right-click / long-press menu for the map, a route segment or a waypoint.
 * Reference values: white, radius 4px, padding 8px 0, shadow-8, placed 5px below/right of the
 * pointer; rows padding 7px 8px (35px tall), 20px icons rgba(0,0,0,.54).
 */
export interface MapContextMenuProps {
  event: MapContextEvent;
  /** Routing mode of the clicked segment (line menus only). */
  legMode?: RoutingMode;
  hasRoute: boolean;
  onClose: () => void;
  onSetLegMode: (legIndex: number, m: RoutingMode) => void;
  onFollowRoadsTo: () => void;
  onStraightLineTo: () => void;
  onAddMidpoint: (legIndex: number) => void;
  onRemovePoint: (index: number) => void;
  onExportGpx: () => void;
  onCopied: (text: string) => void;
}

const LEG_MODES: { id: RoutingMode; label: string }[] = [
  { id: "foot", label: "Foot" },
  { id: "bike", label: "Road bike" },
  { id: "car", label: "Car" },
  { id: "manual", label: "Manual" },
];

/** 5 decimals, trailing zeros trimmed (reference: "53.4447, -113.66437"). */
const coord = (n: number) => String(Number(n.toFixed(5)));

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

function Row({
  icon: I,
  label,
  onSelect,
  role = "menuitem",
  checked,
  ariaLabel,
  disabled,
}: {
  icon?: Icon;
  label: string;
  onSelect: () => void;
  role?: "menuitem" | "menuitemcheckbox";
  checked?: boolean;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role === "menuitemcheckbox" ? !!checked : undefined}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onSelect}
      className="flex w-full cursor-pointer items-center border-0 bg-transparent px-2 py-[7px] text-left whitespace-nowrap text-[rgba(0,0,0,0.7)] select-none [line-height:normal] focus:bg-[rgba(0,0,0,0.1)] focus:outline-none active:bg-[rgba(0,0,0,0.2)] disabled:cursor-default disabled:bg-transparent disabled:text-[rgba(0,0,0,0.12)] [@media(any-hover:hover)]:hover:bg-[rgba(0,0,0,0.1)]"
    >
      <span className="my-[-1px] flex h-5 w-5 flex-none text-[20px] text-[rgba(0,0,0,0.54)] [button:disabled_&]:text-inherit">
        {I && <I />}
      </span>
      <span className="flex-auto overflow-hidden px-2 text-ellipsis">{label}</span>
    </button>
  );
}

export default function MapContextMenu(p: MapContextMenuProps) {
  const { event: e, onClose } = p;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Place 5px from the pointer; flip left/up when it would overflow the viewport.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = e.clientX + 5;
    let top = e.clientY + 5;
    if (left + width > vw - 4) left = Math.max(4, e.clientX - 5 - width);
    if (top + height > vh - 4) top = Math.max(4, Math.min(vh - height - 4, e.clientY - 5 - height));
    setPos({ left, top });
  }, [e]);

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus({ preventScroll: true });
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        onClose();
        return;
      }
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
      ev.preventDefault();
      const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const n = items.length;
      items[(i + (ev.key === "ArrowDown" ? 1 : n - 1)) % n]?.focus();
    };
    const onDown = (ev: PointerEvent) => {
      if (!ref.current?.contains(ev.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const text = `${coord(e.lngLat[1])}, ${coord(e.lngLat[0])}`;
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(
      () => p.onCopied(text),
      () => window.prompt("Copy GPS coordinates", text),
    );
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={e.kind === "line" ? "segment options" : e.kind === "waypoint" ? "point options" : "map options"}
      onContextMenu={(ev) => ev.preventDefault()}
      style={{ left: pos?.left ?? e.clientX + 5, top: pos?.top ?? e.clientY + 5, visibility: pos ? "visible" : "hidden" }}
      className="fixed z-[45] flex min-w-[150px] flex-col overflow-hidden rounded-[4px] bg-white py-2 text-base shadow-[var(--shadow-8)]"
    >
      {e.kind === "line" && (
        <>
          {LEG_MODES.map((m) => (
            <Row
              key={m.id}
              role="menuitemcheckbox"
              checked={p.legMode === m.id}
              icon={p.legMode === m.id ? CheckIcon : undefined}
              label={m.label}
              onSelect={run(() => p.onSetLegMode(e.legIndex, m.id))}
            />
          ))}
          <hr className="m-0 h-px flex-none border-0 bg-[rgba(0,0,0,0.12)]" />
        </>
      )}
      <Row icon={FollowRoadsIcon} label="Follow roads to here" onSelect={run(p.onFollowRoadsTo)} />
      <Row icon={StraightToIcon} label="Straight line to here" onSelect={run(p.onStraightLineTo)} />
      {e.kind === "line" && (
        <Row icon={MidpointIcon} label="Add midpoint" onSelect={run(() => p.onAddMidpoint(e.legIndex))} />
      )}
      {e.kind === "waypoint" && (
        <Row icon={DeleteIcon} label="Remove point" onSelect={run(() => p.onRemovePoint(e.waypointIndex))} />
      )}
      <Row icon={DownloadIcon} label="Export as GPX" disabled={!p.hasRoute} onSelect={run(p.onExportGpx)} />
      <Row icon={CopyIcon} label={text} ariaLabel="Copy GPS coordinates" onSelect={run(copy)} />
    </div>
  );
}
