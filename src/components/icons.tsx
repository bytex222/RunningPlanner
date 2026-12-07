import type { SVGProps } from "react";

/**
 * Icon set. Paths are Material Design icons (Apache-2.0), matching the
 * glyphs extracted from the reference UI. All are 24x24 viewBox, fill=currentColor.
 * Default size is 1em with font-size 24px (class "svg-icon").
 */
type IconProps = SVGProps<SVGSVGElement>;

function make(d: string, name: string) {
  function Icon({ className, ...props }: IconProps) {
    return (
      <svg
        className={className ? `svg-icon ${className}` : "svg-icon"}
        viewBox="0 0 24 24"
        focusable="false"
        aria-hidden="true"
        {...props}
      >
        <path d={d} />
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

// Route actions (top-left)
export const CloseIcon = make(
  "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  "CloseIcon",
);
export const UndoIcon = make(
  "M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8",
  "UndoIcon",
);
export const RedoIcon = make(
  "M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7z",
  "RedoIcon",
);
export const ReverseIcon = make(
  "M6.99 11 3 15l3.99 4v-3H14v-2H6.99zM21 9l-3.99-4v3H10v2h7.01v3z",
  "ReverseIcon",
);

// Routing modes (top-center)
export const WalkIcon = make(
  "M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2M9.8 8.9 7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6z",
  "WalkIcon",
);
export const BikeIcon = make(
  "M15.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2M5 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5m0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5m5.8-10 2.4-2.4.8.8c1.3 1.3 3 2.1 5.1 2.1V9c-1.5 0-2.7-.6-3.6-1.5l-1.9-1.9c-.5-.4-1-.6-1.6-.6s-1.1.2-1.4.6L7.8 8.4c-.4.4-.6.9-.6 1.4 0 .6.2 1.1.6 1.4L11 14v5h2v-6.2zM19 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5m0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5",
  "BikeIcon",
);
export const CarIcon = make(
  "M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16m11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5M5 11l1.5-4.5h11L19 11z",
  "CarIcon",
);
export const StraightLineIcon = make(
  "M16.263 4.243a2.502 2.502 0 0 0-.558 2.68l-8.846 8.845a2.502 2.502 0 0 0-2.68.56c-.912.911-.912 2.495.064 3.471s2.56.976 3.535 0a2.502 2.502 0 0 0 .559-2.68l8.846-8.846c.898.347 1.951.17 2.68-.558a2.5 2.5 0 0 0-3.536-3.536z",
  "StraightLineIcon",
);

// Top-right
export const SearchIcon = make(
  "M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14",
  "SearchIcon",
);
export const LinkIcon = make(
  "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1M8 13h8v-2H8zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5",
  "LinkIcon",
);
export const MenuIcon = make("M3 18h18v-2H3zm0-5h18v-2H3zm0-7v2h18V6z", "MenuIcon");
export const PlaceIcon = make(
  "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7m0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5",
  "PlaceIcon",
);

// Bottom-left map controls
export const LocationIcon = make(
  "M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4m8.94 3c-.46-4.17-3.77-7.48-7.94-7.94V1h-2v2.06C6.83 3.52 3.52 6.83 3.06 11H1v2h2.06c.46 4.17 3.77 7.48 7.94 7.94V23h2v-2.06c4.17-.46 7.48-3.77 7.94-7.94H23v-2zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7",
  "LocationIcon",
);
// Material "u_turn_left": out-and-back toggle
export const OutAndBackIcon = make(
  "M18 9v12h-2V9c0-2.21-1.79-4-4-4S8 6.79 8 9v4.17l1.59-1.59L11 13l-4 4-4-4 1.41-1.41L6 13.17V9c0-3.31 2.69-6 6-6s6 2.69 6 6",
  "OutAndBackIcon",
);
// Material "radio_button_checked": record / track position
export const TrackIcon = make(
  "M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5m0-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8",
  "TrackIcon",
);
// Material "add_location": add a point where you stand
export const AddLocationIcon = make(
  "M12 2C8.14 2 5 5.14 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.86-3.14-7-7-7m4 8h-3v3h-2v-3H8V8h3V5h2v3h3z",
  "AddLocationIcon",
);
export const TerrainIcon = make("m14 6-3.75 5 2.85 3.8-1.6 1.2C9.81 13.75 7 10 7 10l-6 8h22z", "TerrainIcon");
export const FitIcon = make(
  "M15 3l2.3 2.3-2.89 2.87 1.42 1.42L18.7 6.7 21 9V3zM3 9l2.3-2.3 2.87 2.89 1.42-1.42L6.7 5.3 9 3H3zm6 12l-2.3-2.3 2.89-2.87-1.42-1.42L5.3 17.3 3 15v6zm12-6l-2.3 2.3-2.87-2.89-1.42 1.42 2.89 2.87L15 21h6z",
  "FitIcon",
);

// Zoom (bottom-right)
export const ZoomInIcon = make("M4,11h7v-7h2v7h7v2h-7v7h-2v-7h-7Z", "ZoomInIcon");
export const ZoomOutIcon = make("M4,11h16v2h-16Z", "ZoomOutIcon");

// Delete target (bottom-center)
export const DeleteIcon = make("M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z", "DeleteIcon");

// Menu items
export const CheckIcon = make("M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z", "CheckIcon");
export const SaveIcon = make(
  "M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3m3-10H5V5h10z",
  "SaveIcon",
);
export const FolderOpenIcon = make(
  "M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2m0 12H4V8h16z",
  "FolderOpenIcon",
);
export const DownloadIcon = make("M19 9h-4V3H9v6H5l7 7zM5 18v2h14v-2z", "DownloadIcon");
export const PrintIcon = make(
  "M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3m-3 11H8v-5h8zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1m-1-9H6v4h12z",
  "PrintIcon",
);
export const UpIcon = make("M7 14l5-5 5 5z", "UpIcon");
export const DownIcon = make("M7 10l5 5 5-5z", "DownIcon");

// Context menu (segment / point actions). Drawn to match the reference glyph shapes.
function makeWithDot(d: string, cx: number, name: string) {
  function Icon({ className, ...props }: IconProps) {
    return (
      <svg className={className ? `svg-icon ${className}` : "svg-icon"} viewBox="0 0 24 24" focusable="false" aria-hidden="true" {...props}>
        <path d={d} />
        <circle cx={cx} cy={12} r={2.5} />
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}
export const FollowRoadsIcon = makeWithDot(
  "M13.57 15.43c-1.55.57-3.28-.24-3.84-1.79l-.57-1.55c-.19-.52-.76-.78-1.28-.6l-5.14 1.87-.68-1.87 5.16-1.88c1.55-.57 3.28.24 3.84 1.79l.57 1.55c.19.52.76.78 1.28.6l3.3-1.2.69 1.89z",
  20.5,
  "FollowRoadsIcon",
);
export const StraightToIcon = makeWithDot("M3 11h9v2H3zM12 8l5 4-5 4z", 20.5, "StraightToIcon");
export const MidpointIcon = makeWithDot("M3 11h5.5v2H3zM15.5 11H21v2h-5.5z", 12, "MidpointIcon");
export const CopyIcon = make(
  "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
  "CopyIcon",
);
// Arrow-key glyphs used in the shortcuts dialog.
export const KeyLeftIcon = make("M18 22 5 12 18 2z", "KeyLeftIcon");
export const KeyRightIcon = make("m6 2 13 10L6 22z", "KeyRightIcon");
export const KeyUpIcon = make("M2 18 12 5l10 13z", "KeyUpIcon");
export const KeyDownIcon = make("M22 6 12 19 2 6z", "KeyDownIcon");
