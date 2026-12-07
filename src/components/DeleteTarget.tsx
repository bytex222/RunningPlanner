import { forwardRef } from "react";
import { DeleteIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Drop zone shown while dragging a waypoint (bottom-center).
 * Exact: 56px circle, bg #e0004f, white icon, shadow-6, margin-bottom 8px.
 * hidden: opacity 0 / visibility hidden; visible: opacity .3; active (pointer over): opacity 1, icon scale 1.05.
 * transition .25s cubic-bezier(.4,0,.2,1) on color, opacity, bg, box-shadow, visibility.
 */
const DeleteTarget = forwardRef<HTMLDivElement, { visible: boolean; active: boolean }>(function DeleteTarget(
  { visible, active },
  ref,
) {
  return (
    <div
      ref={ref}
      aria-hidden={!visible}
      aria-label="Drop here to delete point"
      className={cn(
        "pointer-events-none mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-[#e0004f] leading-none text-white shadow-6",
        "transition-[color,opacity,background-color,box-shadow,visibility] duration-250 ease-[cubic-bezier(0.4,0,0.2,1)]",
        visible ? "visible" : "invisible",
        !visible ? "opacity-0" : active ? "opacity-100" : "opacity-30",
      )}
    >
      <DeleteIcon
        className={cn(
          "transition-transform duration-250 ease-[cubic-bezier(0.4,0,0.2,1)]",
          active && "scale-105",
        )}
      />
    </div>
  );
});

export default DeleteTarget;
