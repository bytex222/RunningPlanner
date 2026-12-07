"use client";

import { useEffect, useRef, type ComponentType, type ReactNode, type SVGProps } from "react";
import type { MapStyleId, RoutingMode, Units } from "@/types/route";
import {
  AddLocationIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  FitIcon,
  FolderOpenIcon,
  LinkIcon,
  LocationIcon,
  OutAndBackIcon,
  PrintIcon,
  RedoIcon,
  ReverseIcon,
  SaveIcon,
  TerrainIcon,
  TrackIcon,
  UndoIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";

export interface AppMenuProps {
  open: boolean;
  variant: "dropdown" | "drawer";
  onClose: () => void;
  searchSlot?: ReactNode;
  canUndo: boolean;
  canRedo: boolean;
  hasRoute: boolean;
  canReverse: boolean;
  outAndBack: boolean;
  tracking: boolean;
  mode: RoutingMode;
  units: Units;
  mapStyle: MapStyleId;
  showDistanceMarkers: boolean;
  elevationOpen: boolean;
  onUndo(): void;
  onRedo(): void;
  onReverse(): void;
  onToggleOutAndBack(): void;
  onClear(): void;
  onSave(): void;
  onOpen(): void;
  onMode(m: RoutingMode): void;
  onMapStyle(s: MapStyleId): void;
  onUnits(u: Units): void;
  onToggleDistanceMarkers(): void;
  onFit(): void;
  onToggleElevation(): void;
  onLocate(): void;
  onToggleTracking(): void;
  onAddPointHere(): void;
  onShare(): void;
  onExportGpx(): void;
  onPrint(): void;
  canPrint: boolean;
  onShortcuts(): void;
}

type IconType = ComponentType<SVGProps<SVGSVGElement>>;

interface ItemProps {
  label: string;
  icon?: IconType | null;
  disabled?: boolean;
  role?: "menuitem" | "menuitemradio" | "menuitemcheckbox";
  checked?: boolean;
  onSelect: () => void;
}

function Item({ label, icon: Icon, disabled, role = "menuitem", checked, onSelect }: ItemProps) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role === "menuitem" ? undefined : !!checked}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex w-full cursor-pointer select-none items-center whitespace-nowrap border-0 bg-transparent px-[8px] py-[4px] text-left [line-height:normal] text-inherit",
        "hover:bg-[rgba(0,0,0,.1)] active:bg-[rgba(0,0,0,.2)]",
        "disabled:cursor-default disabled:bg-transparent disabled:text-[rgba(0,0,0,.12)]"
      )}
    >
      <span
        className={cn(
          "my-[-1px] flex h-[20px] w-[20px] flex-none items-center justify-center text-[20px]",
          disabled ? "text-[rgba(0,0,0,.12)]" : "text-[rgba(0,0,0,.54)]"
        )}
      >
        {Icon ? <Icon className="h-[20px] w-[20px] text-[20px]" /> : null}
      </span>
      <span className="flex-[1_1_auto] overflow-hidden text-ellipsis px-[8px]">{label}</span>
    </button>
  );
}

function Subheader({ children }: { children: ReactNode }) {
  return (
    <li
      role="presentation"
      className="sticky top-0 z-[1] flex items-center bg-white text-[12px] font-semibold uppercase tracking-[.1em] text-[rgba(0,0,0,.24)]"
    >
      <span className="absolute left-0 right-0 top-0 h-px bg-[rgba(0,0,0,.12)]" />
      <span className="relative bg-white px-[10px] leading-[15px]">{children}</span>
    </li>
  );
}

function Divider() {
  return <li role="separator" className="m-0 h-px shrink-0 border-0 bg-[rgba(0,0,0,.12)]" />;
}

function Li({ children }: { children: ReactNode }) {
  return (
    <li role="none" className="m-0 p-0">
      {children}
    </li>
  );
}

const MODES: { id: RoutingMode; label: string }[] = [
  { id: "foot", label: "Foot" },
  { id: "bike", label: "Road bike" },
  { id: "car", label: "Car" },
  { id: "manual", label: "Manual" },
];

const STYLES: { id: MapStyleId; label: string }[] = [
  { id: "roads", label: "Roads" },
  { id: "terrain", label: "Terrain" },
  { id: "satellite", label: "Satellite" },
];

const UNITS: { id: Units; label: string }[] = [
  { id: "mi", label: "Miles" },
  { id: "km", label: "Kilometers" },
];

export default function AppMenu(p: AppMenuProps) {
  const { open, variant, onClose } = p;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && ref.current?.parentElement?.contains(target)) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    if (variant === "dropdown") document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, variant, onClose]);

  if (!open) return null;

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const unitLabel = p.units === "km" ? "km" : "mi";

  const list = (
    <ul
      role="menu"
      className="m-0 flex w-full min-w-[150px] list-none flex-col bg-white p-0 text-[rgba(0,0,0,.7)]"
    >
      {variant === "drawer" && p.searchSlot ? (
        <li role="none" className="px-[8px] py-[4px]">
          {p.searchSlot}
        </li>
      ) : null}

      <Li>
        <Item label="Undo" icon={UndoIcon} disabled={!p.canUndo} onSelect={run(p.onUndo)} />
      </Li>
      <Li>
        <Item label="Redo" icon={RedoIcon} disabled={!p.canRedo} onSelect={run(p.onRedo)} />
      </Li>
      <Li>
        <Item
          label="Reverse route"
          icon={ReverseIcon}
          disabled={!p.canReverse}
          onSelect={run(p.onReverse)}
        />
      </Li>
      <Li>
        <Item
          label="Out and back"
          role="menuitemcheckbox"
          checked={p.outAndBack}
          icon={p.outAndBack ? CheckIcon : OutAndBackIcon}
          disabled={!p.canReverse}
          onSelect={run(p.onToggleOutAndBack)}
        />
      </Li>
      <Li>
        <Item label="Clear route" icon={CloseIcon} disabled={!p.hasRoute} onSelect={run(p.onClear)} />
      </Li>

      <Subheader>Account</Subheader>
      <Li>
        <Item label="Save route" icon={SaveIcon} disabled={!p.hasRoute} onSelect={run(p.onSave)} />
      </Li>
      <Li>
        <Item label="Open route / GPX…" icon={FolderOpenIcon} onSelect={run(p.onOpen)} />
      </Li>

      <Subheader>Routing</Subheader>
      {MODES.map((m) => (
        <Li key={m.id}>
          <Item
            label={m.label}
            role="menuitemradio"
            checked={p.mode === m.id}
            icon={p.mode === m.id ? CheckIcon : null}
            onSelect={run(() => p.onMode(m.id))}
          />
        </Li>
      ))}

      <Subheader>Map style</Subheader>
      {STYLES.map((s) => (
        <Li key={s.id}>
          <Item
            label={s.label}
            role="menuitemradio"
            checked={p.mapStyle === s.id}
            icon={p.mapStyle === s.id ? CheckIcon : null}
            onSelect={run(() => p.onMapStyle(s.id))}
          />
        </Li>
      ))}

      <Subheader>Units</Subheader>
      {UNITS.map((u) => (
        <Li key={u.id}>
          <Item
            label={u.label}
            role="menuitemradio"
            checked={p.units === u.id}
            icon={p.units === u.id ? CheckIcon : null}
            onSelect={run(() => p.onUnits(u.id))}
          />
        </Li>
      ))}
      <Li>
        <Item
          label={`Show ${unitLabel} markers`}
          role="menuitemcheckbox"
          checked={p.showDistanceMarkers}
          icon={p.showDistanceMarkers ? CheckIcon : null}
          onSelect={run(p.onToggleDistanceMarkers)}
        />
      </Li>

      <Divider />
      <Li>
        <Item label="Fit route to screen" icon={FitIcon} disabled={!p.hasRoute} onSelect={run(p.onFit)} />
      </Li>
      <Li>
        <Item
          label={p.elevationOpen ? "Hide elevation profile" : "Show elevation profile"}
          icon={TerrainIcon}
          onSelect={run(p.onToggleElevation)}
        />
      </Li>
      <Li>
        <Item label="Find your location" icon={LocationIcon} onSelect={run(p.onLocate)} />
      </Li>
      <Li>
        <Item
          label={p.tracking ? "Stop tracking" : "Track my position as route"}
          icon={TrackIcon}
          role="menuitemcheckbox"
          checked={p.tracking}
          onSelect={run(p.onToggleTracking)}
        />
      </Li>
      <Li>
        <Item label="Add point at my location" icon={AddLocationIcon} onSelect={run(p.onAddPointHere)} />
      </Li>

      <Divider />
      <Li>
        <Item label="Share…" icon={LinkIcon} onSelect={run(p.onShare)} />
      </Li>
      <Li>
        <Item
          label="Export as GPX"
          icon={DownloadIcon}
          disabled={!p.hasRoute}
          onSelect={run(p.onExportGpx)}
        />
      </Li>
      <Li>
        <Item
          label="Print / save image…"
          icon={PrintIcon}
          disabled={!p.canPrint}
          onSelect={run(p.onPrint)}
        />
      </Li>

      <Divider />
      <Li>
        <Item label="Keyboard shortcuts" onSelect={run(p.onShortcuts)} />
      </Li>
    </ul>
  );

  if (variant === "drawer") {
    return (
      <div ref={ref}>
        <div className="fixed inset-0 z-[41] bg-[rgba(0,0,0,.5)]" onClick={onClose} aria-hidden="true" />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className="fixed bottom-0 right-0 top-0 z-[42] flex max-w-[250px] overflow-y-auto overscroll-contain bg-white py-[8px]"
        >
          {list}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className="absolute right-0 top-[105%] z-10 m-0 flex max-h-[calc(100vh-62px)] min-w-[150px] overflow-y-auto overflow-x-hidden overscroll-contain rounded-[4px] bg-white py-[8px] shadow-[0_5px_5px_-3px_rgba(0,0,0,.2),0_8px_10px_1px_rgba(0,0,0,.14),0_3px_14px_2px_rgba(0,0,0,.12)]"
    >
      {list}
    </div>
  );
}
