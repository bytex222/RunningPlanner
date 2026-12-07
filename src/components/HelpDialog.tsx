"use client";

import Modal from "@/components/Modal";
import {
  BikeIcon,
  CarIcon,
  DeleteIcon,
  RedoIcon,
  StraightLineIcon,
  TerrainIcon,
  UndoIcon,
  WalkIcon,
} from "@/components/icons";

const I = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex align-[-4px] text-[20px] text-[rgba(0,0,0,0.54)]">{children}</span>
);

const H = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mt-5 mb-2 text-[20px] leading-[30px] font-medium">{children}</h2>
);

export default function HelpDialog({
  open,
  onClose,
  onShortcuts,
}: {
  open: boolean;
  onClose: () => void;
  onShortcuts: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Running Planner" width={600} className="[&_p]:my-3">
      <p className="mt-0">
        Running Planner maps runs, walks, rides and drives. Build a route on the map, see how far it is and how
        much climbing it has, then share it or take it with you as a GPX file.
      </p>

      <H>Plan a route</H>
      <p>
        Click or tap the map to add points; each new segment follows roads or paths to get there. Drag a point to
        move it, or drag the line between two points to add one in the middle. <I><UndoIcon /></I> Undo and{" "}
        <I><RedoIcon /></I> redo step through your changes.
      </p>
      <p>
        To delete a point, shift-click it, drop it on the <I><DeleteIcon /></I> bin that appears while dragging, or
        right-click it and choose <b>Remove point</b>. Control-click draws a straight segment instead of following
        roads.
      </p>
      <p>
        Right-click (or long-press) a segment to change how just that segment is routed, add a midpoint, or copy
        the coordinates under the pointer. Right-click anywhere else to route to that spot.
      </p>
      <p>
        The distance in the corner updates as you go; click it to switch between kilometres and miles. Click{" "}
        <I><TerrainIcon /></I> for an elevation profile.
      </p>

      <H>Routing modes</H>
      <ul className="my-3 pl-6">
        <li><I><WalkIcon /></I> Foot: shortest walkable roads, paths and trails, in either direction.</li>
        <li><I><BikeIcon /></I> Road bike: roads suited to cycling, respecting one-way streets.</li>
        <li><I><CarIcon /></I> Car: fastest roads for driving.</li>
        <li><I><StraightLineIcon /></I> Manual: straight lines, for off-road sections.</li>
      </ul>
      <p>A mode change applies to new segments; existing segments keep the mode they were drawn with.</p>

      <H>Keyboard</H>
      <p className="mb-0">
        Everything works without a mouse. Press <b>m</b> to focus the map, move the centre with the arrow keys and
        press <b>Space</b> to drop a point there.{" "}
        <button
          type="button"
          onClick={onShortcuts}
          className="cursor-pointer border-0 bg-transparent p-0 text-[#2196f3] [font:inherit] hover:underline"
        >
          See all keyboard shortcuts
        </button>
        .
      </p>
    </Modal>
  );
}
