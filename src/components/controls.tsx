"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Tooltip } from "@base-ui/react/tooltip";
import { cn } from "@/lib/utils";

/**
 * Floating white button bar. Exact target values:
 * bg #fff, radius 5px, shadow-1, line-height 0, first/last child get rounded corners.
 */
export function ButtonGroup({
  orientation = "horizontal",
  className,
  as: Tag = "div",
  ...props
}: HTMLAttributes<HTMLElement> & { orientation?: "horizontal" | "vertical"; as?: "div" | "nav" }) {
  return (
    <Tag
      className={cn("btn-group", orientation === "vertical" ? "btn-group--vertical" : "btn-group--horizontal", className)}
      {...props}
    />
  );
}

/**
 * 48x32 icon button (32x32 when `square`). Icon colour rgba(0,0,0,.5);
 * hover bg rgba(0,0,0,.12); active (pressed state) bg rgba(0,0,0,.24) + colour rgba(0,0,0,.6);
 * disabled colour rgba(0,0,0,.12).
 *
 * Shows `label` as a tooltip on hover / keyboard focus (mouse devices only;
 * touch never opens it). Needs a `Tooltip.Provider` higher up for shared delay.
 */
export function ControlButton({
  label,
  active,
  square,
  tooltipSide = "bottom",
  className,
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  label: string;
  active?: boolean;
  square?: boolean;
  tooltipSide?: "top" | "bottom" | "left" | "right";
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn("ctrl-btn", square && "ctrl-btn--square", active && "ctrl-btn--active", className)}
        {...props}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side={tooltipSide} sideOffset={6} className="ctrl-btn-tooltip-positioner">
          <Tooltip.Popup className="ctrl-btn-tooltip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export const TooltipProvider = Tooltip.Provider;
