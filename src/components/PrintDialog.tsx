"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ElevationSample, LngLat, MapStyleId, Units } from "@/types/route";
import Modal from "@/components/Modal";
import { fetchElevationProfile } from "@/lib/elevation";
import { downloadBlob } from "@/lib/serialize";
import {
  autoOrientation,
  pageSize,
  renderRouteImage,
  type ColorMode,
  type Orientation,
  type PaperSize,
  type PrintOptions,
} from "@/lib/printMap";
import { cn } from "@/lib/utils";

export interface PrintDialogProps {
  onClose: () => void;
  line: LngLat[];
  units: Units;
  mapStyle: MapStyleId;
  /** metres */
  distance: number;
  showMarkers: boolean;
  /** Elevation samples for this exact line, if the profile panel already loaded them. */
  elevation: ElevationSample[] | null;
}

const PREVIEW_SCALE = 0.4;

/** Elevation fetched by the dialog for the last route, so reopening it doesn't refetch. */
let elevationCache: { line: LngLat[]; samples: ElevationSample[] } | null = null;

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode image"))), "image/png"));

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "route";

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/** Print a PNG through a hidden iframe sized to the chosen paper. */
function printImage(blob: Blob, title: string, paper: PaperSize, orientation: Orientation) {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  iframe.srcdoc = `<!doctype html><html><head><title>${esc(title)}</title><style>
@page { size: ${paper === "a4" ? "A4" : "letter"} ${orientation}; margin: 8mm; }
html, body { margin: 0; padding: 0; overflow: hidden; }
img { display: block; width: 100%; height: 100vh; object-fit: contain; }
</style></head><body><img alt="" src="${url}"></body></html>`;
  const cleanup = () => {
    iframe.remove();
    URL.revokeObjectURL(url);
  };
  iframe.onload = () => {
    const win = iframe.contentWindow;
    const img = iframe.contentDocument?.querySelector("img");
    if (!win || !img) return cleanup();
    const go = () => {
      win.addEventListener("afterprint", () => setTimeout(cleanup, 0));
      win.focus();
      win.print();
      // Some browsers never fire afterprint; don't leak the frame forever.
      setTimeout(cleanup, 60_000);
    };
    if (img.complete) go();
    else img.onload = go;
  };
  document.body.appendChild(iframe);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1 p-0 text-[12px] font-semibold uppercase tracking-[.1em] text-[rgba(0,0,0,.5)]">
        {label}
      </legend>
      {children}
    </fieldset>
  );
}

function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex overflow-hidden rounded-[4px] border border-[rgba(0,0,0,.23)]">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "flex-1 cursor-pointer border-0 border-l border-[rgba(0,0,0,.23)] px-2 py-[6px] text-[14px] first:border-l-0",
            value === o.id ? "bg-[#6e6ef8] text-white" : "bg-white text-[rgba(0,0,0,.75)] hover:bg-[rgba(0,0,0,.06)]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Check({ label, checked, onChange, note }: { label: string; checked: boolean; onChange: (v: boolean) => void; note?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-[14px] leading-5">
      <input type="checkbox" className="mt-[3px] accent-[#6e6ef8]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {note && <span className="block text-[12px] text-[rgba(0,0,0,.5)]">{note}</span>}
      </span>
    </label>
  );
}

export default function PrintDialog({ onClose, line, units, mapStyle, distance, showMarkers, elevation }: PrintDialogProps) {
  const [title, setTitle] = useState("Running route");
  const [color, setColor] = useState<ColorMode>("color");
  // Starts on the map style shown on screen; changing it here doesn't touch the main map.
  const [style, setStyle] = useState<MapStyleId>(mapStyle);
  const [paper, setPaper] = useState<PaperSize>(() =>
    typeof navigator !== "undefined" && /^en-(US|CA)$|^es-MX$/.test(navigator.language) ? "letter" : "a4",
  );
  const [orient, setOrient] = useState<Orientation | "auto">("auto");
  const [markers, setMarkers] = useState(showMarkers);
  const [withElevation, setWithElevation] = useState(true);
  const [withScale, setWithScale] = useState(true);

  const [fetched, setFetched] = useState<{ samples: ElevationSample[] | null; error: boolean }>(() => ({
    samples: elevationCache?.line === line ? elevationCache.samples : null,
    error: false,
  }));
  const samples = elevation ?? fetched.samples;

  // The last finished preview, and which options/nonce it was drawn for (stale => still rendering).
  const [rendered, setRendered] = useState<{ url: string | null; for: unknown; nonce: number }>({ url: null, for: null, nonce: -1 });
  const [previewNonce, setPreviewNonce] = useState(0);
  const [exporting, setExporting] = useState<null | "png" | "print">(null);
  const [error, setError] = useState<string | null>(null);
  const previewCtrl = useRef<AbortController | null>(null);

  const orientation: Orientation = orient === "auto" ? autoOrientation(line) : orient;

  // Fetch elevation ourselves when the profile panel hasn't.
  useEffect(() => {
    if (!withElevation || elevation || fetched.samples || fetched.error || line.length < 2) return;
    const ctrl = new AbortController();
    fetchElevationProfile(line, ctrl.signal)
      .then((s) => {
        elevationCache = { line, samples: s };
        setFetched({ samples: s, error: false });
      })
      .catch((e: unknown) => {
        if (!isAbort(e)) setFetched({ samples: null, error: true });
      });
    return () => ctrl.abort();
  }, [withElevation, elevation, fetched, line]);

  const options = useCallback(
    (scale: number, signal: AbortSignal): PrintOptions => ({
      line,
      units,
      mapStyle: style,
      color,
      paper,
      orientation,
      title: title.trim(),
      distance,
      include: { markers, elevation: withElevation, scale: withScale },
      elevation: samples ?? undefined,
      scale,
      signal,
    }),
    [line, units, style, color, paper, orientation, title, distance, markers, withElevation, withScale, samples],
  );

  // Debounced low-res preview.
  useEffect(() => {
    if (exporting) return;
    const ctrl = new AbortController();
    previewCtrl.current = ctrl;
    const t = window.setTimeout(async () => {
      try {
        const canvas = await renderRouteImage(options(PREVIEW_SCALE, ctrl.signal));
        const url = URL.createObjectURL(await toBlob(canvas));
        if (ctrl.signal.aborted) return URL.revokeObjectURL(url);
        setRendered((old) => {
          if (old.url) URL.revokeObjectURL(old.url);
          return { url, for: options, nonce: previewNonce };
        });
        setError(null);
      } catch (e) {
        if (isAbort(e) || ctrl.signal.aborted) return;
        console.error(e);
        setError("Couldn't draw the map. Check your connection and try again.");
        setRendered((old) => ({ ...old, for: options, nonce: previewNonce }));
      }
    }, 300);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [options, exporting, previewNonce]);

  // Free the last preview on close.
  const previewRef = useRef(rendered.url);
  useEffect(() => {
    previewRef.current = rendered.url;
  }, [rendered.url]);
  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const run = async (kind: "png" | "print") => {
    previewCtrl.current?.abort();
    setExporting(kind);
    setError(null);
    try {
      const canvas = await renderRouteImage(options(1, new AbortController().signal));
      const blob = await toBlob(canvas);
      if (kind === "png") downloadBlob(`${slug(title)}.png`, blob);
      else printImage(blob, title.trim() || "Route", paper, orientation);
    } catch (e) {
      console.error(e);
      setError(kind === "png" ? "Couldn't create the image." : "Couldn't prepare the page for printing.");
    } finally {
      setExporting(null);
      setPreviewNonce((n) => n + 1);
    }
  };

  const [pw, ph] = pageSize(paper, orientation);
  const busy = exporting !== null;
  const preview = rendered.url;
  const previewBusy = rendered.for !== options || rendered.nonce !== previewNonce;
  const elevationNote = withElevation
    ? !samples
      ? fetched.error
        ? "Elevation unavailable right now"
        : "Loading elevation…"
      : undefined
    : undefined;

  return (
    <Modal open onClose={onClose} title="Print or save image" width={920}>
      <div className="flex flex-col gap-5 min-[750px]:flex-row">
        <div className="flex min-w-0 flex-1 items-center justify-center rounded-[4px] bg-[#e8e8e8] p-3">
          <div
            className="relative w-full max-w-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.3)]"
            style={{ aspectRatio: `${pw} / ${ph}`, maxHeight: "60vh", width: pw > ph ? "100%" : "auto", height: pw > ph ? "auto" : "60vh" }}
          >
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Preview of the printed route" className="block h-full w-full" />
            )}
            {(previewBusy || busy) && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/60 text-[14px] text-[rgba(0,0,0,.6)]">
                {busy ? (exporting === "png" ? "Creating image…" : "Preparing page…") : "Rendering preview…"}
              </div>
            )}
          </div>
        </div>

        <div className="flex w-full flex-none flex-col gap-4 min-[750px]:w-[240px]">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[.1em] text-[rgba(0,0,0,.5)]">Title</span>
            <input
              type="text"
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-[4px] border border-[rgba(0,0,0,.23)] px-2 py-[6px] text-[14px] outline-none focus:border-[#6e6ef8]"
            />
          </label>
          <Field label="Map">
            <Segmented
              name="Map"
              value={style}
              onChange={setStyle}
              options={[{ id: "roads", label: "Roads" }, { id: "terrain", label: "Terrain" }, { id: "satellite", label: "Satellite" }]}
            />
          </Field>
          <Field label="Colour">
            <Segmented name="Colour" value={color} onChange={setColor} options={[{ id: "color", label: "Colour" }, { id: "bw", label: "Black & white" }]} />
          </Field>
          <Field label="Paper">
            <Segmented name="Paper" value={paper} onChange={setPaper} options={[{ id: "a4", label: "A4" }, { id: "letter", label: "Letter" }]} />
          </Field>
          <Field label="Orientation">
            <Segmented
              name="Orientation"
              value={orient}
              onChange={setOrient}
              options={[{ id: "auto", label: "Auto" }, { id: "portrait", label: "Portrait" }, { id: "landscape", label: "Landscape" }]}
            />
          </Field>
          <Field label="Include">
            <div className="flex flex-col gap-1">
              <Check label={`${units === "km" ? "Km" : "Mile"} markers`} checked={markers} onChange={setMarkers} />
              <Check label="Elevation profile" checked={withElevation} onChange={setWithElevation} note={elevationNote} />
              <Check label="Scale bar & north arrow" checked={withScale} onChange={setWithScale} />
            </div>
          </Field>

          {error && (
            <p role="alert" className="m-0 text-[13px] leading-5 text-[#c62828]">
              {error}
            </p>
          )}

          <div className="mt-auto flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void run("png")}
              className="flex-1 cursor-pointer rounded-[4px] border border-[#6e6ef8] bg-white px-3 py-2 text-[14px] font-semibold text-[#6e6ef8] hover:bg-[rgba(110,110,248,.08)] disabled:cursor-default disabled:opacity-50"
            >
              Save PNG
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run("print")}
              className="flex-1 cursor-pointer rounded-[4px] border border-[#6e6ef8] bg-[#6e6ef8] px-3 py-2 text-[14px] font-semibold text-white hover:bg-[#5c5cf0] disabled:cursor-default disabled:opacity-50"
            >
              Print…
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
