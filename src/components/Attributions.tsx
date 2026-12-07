/**
 * Map attribution strip (bottom-right, under the distance badge).
 * Exact target values: 10px Helvetica Neue stack, line-height 1, padding 1px 4px 2px,
 * margin-right -8px (bleeds to viewport edge), bg rgba(235,235,235,.7), colour rgba(0,0,0,.75).
 */
const linkCls =
  "text-[10px] text-[rgba(0,0,0,0.75)] no-underline hover:underline -mt-[3px] pt-[3px] font-[inherit]";

export default function Attributions({ onHelp, esri = false }: { onHelp: () => void; esri?: boolean }) {
  return (
    <footer
      aria-label="map attribution"
      className="-mr-2 flex max-w-[100vw] flex-row bg-[rgba(235,235,235,0.7)] px-1 pt-px pb-[2px] font-attrib text-[10px] leading-none text-[rgba(0,0,0,0.75)] [&>*]:shrink-0 [&>*]:overflow-hidden [&>*]:pb-[0.1em] [&>*]:whitespace-nowrap"
    >
      {esri && (
        <>
          <span>
            Powered by{" "}
            <a className={linkCls} href="https://www.esri.com/" target="_blank" rel="noreferrer">
              Esri
            </a>
          </span>
          <div className="mx-[0.4em]">|</div>
        </>
      )}
      <span>
        Routing{" "}
        <a className={linkCls} href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">
          FOSSGIS OSRM
        </a>
      </span>
      <div className="mx-[0.4em]">|</div>
      <div className="!shrink text-ellipsis">
        Map data{" "}
        <a className={linkCls} href="https://openfreemap.org" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{" "}
        <a className={linkCls} href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">
          © OpenMapTiles
        </a>{" "}
        <a className={linkCls} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap contributors
        </a>
      </div>
      <button
        type="button"
        onClick={onHelp}
        className="ml-[0.5em] -mt-[3px] cursor-pointer border-0 bg-transparent p-0 pt-[3px] pb-px font-attrib text-[10px] leading-none font-medium text-[rgba(0,0,0,0.75)] hover:underline"
      >
        Help
      </button>
    </footer>
  );
}
