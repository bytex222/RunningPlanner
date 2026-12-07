"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { CloseIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Native <dialog> modal matching the reference .Modal: white, radius 5px, shadow-24,
 * backdrop rgba(0,0,0,.5), max-height calc(100% - 96px), title 24px/700 padded 24px 56px 24px 24px,
 * 40px circular close button 16px from the top-right corner.
 */
export default function Modal({
  open,
  onClose,
  title,
  width,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  width: number;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Focus the dialog itself (as the reference does), not the close button.
      d.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        // A click on the ::backdrop targets the dialog element itself.
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ maxWidth: `min(${width}px, calc(100% - 32px))` }}
      className={cn(
        "m-auto outline-none max-h-[calc(100%-96px)] w-full flex-col overflow-hidden rounded-[5px] border-0 bg-white p-0 text-base text-black [line-height:normal] shadow-[0_11px_15px_-7px_rgba(0,0,0,0.2),0_24px_38px_3px_rgba(0,0,0,0.14),0_9px_46px_8px_rgba(0,0,0,0.12)] backdrop:bg-black/50 open:flex",
      )}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute top-4 right-4 z-[1] flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-[24px] leading-none text-[rgba(0,0,0,0.5)] hover:bg-[rgba(0,0,0,0.12)] active:bg-[rgba(0,0,0,0.18)]"
      >
        <CloseIcon />
      </button>
      <h1 className="m-0 flex flex-none py-6 pr-14 pl-6 text-[24px] leading-[24.5px] font-bold">{title}</h1>
      <section className={cn("min-h-0 overflow-y-auto px-6 pb-6 leading-6", className)}>{children}</section>
    </dialog>
  );
}
