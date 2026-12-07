"use client";

import { formatDistanceValue } from "@/lib/geo";
import { cn } from "@/lib/utils";
import type { Units } from "@/types/route";

export interface DistanceBadgeProps {
  metres: number;
  units: Units;
  onToggleUnits: () => void;
}

const SHADOW_REST =
  "shadow-[0_3px_1px_-2px_rgba(0,0,0,.2),0_2px_2px_0_rgba(0,0,0,.14),0_1px_5px_0_rgba(0,0,0,.12)]";
const SHADOW_HOVER =
  "hover:shadow-[0_5px_5px_-3px_rgba(0,0,0,.2),0_8px_10px_1px_rgba(0,0,0,.14),0_3px_14px_2px_rgba(0,0,0,.12)]";
const SHADOW_ACTIVE =
  "active:shadow-[0_2px_4px_-1px_rgba(0,0,0,.2),0_4px_5px_0_rgba(0,0,0,.14),0_1px_10px_0_rgba(0,0,0,.12)]";

export default function DistanceBadge({
  metres,
  units,
  onToggleUnits,
}: DistanceBadgeProps) {
  const value = formatDistanceValue(metres, units);
  const longUnit = units === "km" ? "kilometer" : "mile";
  const otherUnit = units === "km" ? "mi" : "km";

  return (
    <nav aria-label="distance">
      <button
        type="button"
        onClick={onToggleUnits}
        className={cn(
          "group relative z-[2] inline-block cursor-pointer rounded-[10px] border-0",
          "mt-[10px] mb-[5px] pt-0 pr-[6px] pb-0 pl-[4px]",
          "bg-[rgba(235,235,235,0.7)] text-center text-[16px] leading-[18.4px] text-[#333]",
          "[-webkit-tap-highlight-color:transparent]",
          "transition-[box-shadow] duration-100 ease-[cubic-bezier(0.4,0,0.2,1)]",
          SHADOW_REST,
          "hover:bg-[rgba(217,217,217,0.7)]",
          SHADOW_HOVER,
          "active:bg-[rgba(217,217,217,0.7)]",
          SHADOW_ACTIVE,
        )}
      >
        <h1
          aria-label={`${value} ${longUnit}`}
          className={cn(
            "m-0 p-0 font-[family-name:Arial,sans-serif] text-[70px] font-bold leading-[0.9em] tracking-[-4px] whitespace-nowrap text-[#333]",
            "max-[601px]:text-[50px] max-[601px]:tracking-[-2px]",
            "max-[401px]:text-[36px] max-[401px]:tracking-[-1px]",
          )}
        >
          {value} {units}
        </h1>
        <div className="-translate-y-[2px] text-[10px] font-semibold leading-[11.5px] text-[#555] group-hover:text-[#333]">
          click for {otherUnit}
        </div>
      </button>
    </nav>
  );
}
