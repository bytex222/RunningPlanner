"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CloseIcon, PlaceIcon, SearchIcon } from "@/components/icons";
import { searchPlaces } from "@/lib/geocode";
import { cn } from "@/lib/utils";
import type { LngLat, SearchResult } from "@/types/route";

export interface SearchBoxProps {
  near?: LngLat;
  onSelect: (r: SearchResult) => void;
  autoFocus?: boolean;
  /** width 100% (inside mobile drawer); disables the 160/300 widths */
  fluid?: boolean;
  className?: string;
}

const DEBOUNCE_MS = 250;
const MAX_RESULTS = 5;

const iconButton =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-[rgba(0,0,0,.5)] " +
  "hover:[background:radial-gradient(circle_at_center,rgba(0,0,0,.12),rgba(0,0,0,.12)_15px,transparent_15px)] " +
  "active:[background:radial-gradient(circle_at_center,rgba(0,0,0,.18),rgba(0,0,0,.18)_15px,transparent_15px)]";

/** Wrap words of `label` that start-match any query token in <b>. */
function highlight(label: string, query: string): ReactNode[] {
  const tokens = query
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (!tokens.length) return [label];
  const out: ReactNode[] = [];
  const re = /[\p{L}\p{N}'’-]+/gu;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(label))) {
    const word = m[0];
    const lower = word.toLowerCase();
    if (tokens.some((t) => lower.startsWith(t))) {
      if (m.index > last) out.push(label.slice(last, m.index));
      out.push(<b key={m.index}>{word}</b>);
      last = m.index + word.length;
    }
  }
  if (last < label.length) out.push(label.slice(last));
  return out;
}

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException ? e.name === "AbortError" : (e as { name?: string })?.name === "AbortError";
}

export default function SearchBox({ near, onSelect, autoFocus, fluid, className }: SearchBoxProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [text, setText] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [resultsQuery, setResultsQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [focusIndex, setFocusIndex] = useState(-1);

  const cancelPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  // Cleanup on unmount.
  useEffect(() => cancelPending, [cancelPending]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const runSearch = (query: string) => {
    cancelPending();
    if (!query.trim()) {
      setResults([]);
      setFocusIndex(-1);
      return;
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      searchPlaces(query, near, ctrl.signal)
        .then((r) => {
          if (ctrl.signal.aborted) return;
          setResults(r.slice(0, MAX_RESULTS));
          setResultsQuery(query);
          setFocusIndex(-1);
        })
        .catch((e: unknown) => {
          if (isAbortError(e) || ctrl.signal.aborted) return;
          setResults([]);
          setFocusIndex(-1);
        })
        .finally(() => {
          if (abortRef.current === ctrl) abortRef.current = null;
        });
    }, DEBOUNCE_MS);
  };

  const select = (r: SearchResult) => {
    cancelPending();
    setText(r.name);
    setResults([]);
    setFocusIndex(-1);
    inputRef.current?.blur();
    onSelect(r);
  };

  const clear = () => {
    cancelPending();
    setText("");
    setResults([]);
    setFocusIndex(-1);
    inputRef.current?.focus();
  };

  const showList = focused && results.length > 0;
  const open = focused || showList;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!results.length) return;
    select(results[focusIndex >= 0 ? focusIndex : 0]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = results.length;
    switch (e.key) {
      case "ArrowDown":
        if (!n) return;
        e.preventDefault();
        setFocusIndex((i) => (i + 1) % n);
        break;
      case "ArrowUp":
        if (!n) return;
        e.preventDefault();
        setFocusIndex((i) => (i <= 0 ? n - 1 : i - 1));
        break;
      case "Escape":
        e.preventDefault();
        cancelPending();
        setResults([]);
        setFocusIndex(-1);
        inputRef.current?.blur();
        break;
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <form
      role="search"
      onSubmit={onSubmit}
      className={cn(
        "relative z-0 flex h-8 flex-col items-stretch rounded-[5px] [transition:width_0.1s_ease-in-out]",
        fluid ? "w-full" : open ? "w-[300px]" : "w-[160px]",
        className,
      )}
    >
      <div
        aria-label="Search for place or address"
        className={cn(
          "flex h-8 flex-row items-center rounded-[5px] bg-white pl-1",
          showList && "rounded-b-none",
        )}
      >
        <button type="submit" aria-label="Search" className={iconButton}>
          <SearchIcon />
        </button>
        <input
          ref={inputRef}
          type="text"
          placeholder="Search"
            size={1}
          role="combobox"
          aria-expanded={showList}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={showList && focusIndex >= 0 ? optionId(focusIndex) : undefined}
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            runSearch(e.target.value);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          className="m-0 min-w-0 flex-[1_1_0] self-stretch border-0 bg-transparent px-1 py-0 text-[16px] leading-[18.4px] text-black outline-none"
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            className={iconButton}
            onMouseDown={(e) => e.preventDefault()}
            onClick={clear}
          >
            <CloseIcon />
          </button>
        )}
      </div>
      {showList && (
        <div
          role="listbox"
          id={listId}
          onMouseDown={(e) => e.preventDefault()}
          className="absolute top-full right-0 left-0 z-[-1] overflow-hidden rounded-[0_0_5px_5px] bg-white text-black shadow-[0_2px_1px_-1px_rgba(0,0,0,.2),0_1px_1px_0_rgba(0,0,0,.14),0_1px_3px_0_rgba(0,0,0,.12)]"
        >
          {results.map((r, i) => {
            const isFocused = i === focusIndex;
            return (
              <div
                key={r.id + i}
                id={optionId(i)}
                role="option"
                aria-selected={isFocused}
                onClick={() => select(r)}
                className={cn(
                  "flex cursor-pointer items-center overflow-hidden px-2 py-1.5 leading-[18px] whitespace-nowrap select-none",
                  isFocused
                    ? "bg-[rgba(0,0,0,.1)] hover:bg-[rgba(0,0,0,.15)]"
                    : "hover:bg-[rgba(0,0,0,.04)]",
                  "active:bg-[rgba(0,0,0,.2)]",
                )}
              >
                <PlaceIcon className="my-0 mr-[12px] ml-[2px] shrink-0 text-[18px] text-[rgba(0,0,0,.3)]" />
                <div className="min-w-0 truncate text-[14px]">{highlight(r.label, resultsQuery)}</div>
              </div>
            );
          })}
        </div>
      )}
    </form>
  );
}
