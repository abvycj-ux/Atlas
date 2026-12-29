import {
  useEffect,
  useLayoutEffect,
  useState,
  type CSSProperties,
} from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { api, art, type Work } from "./model";

const defaults = { scale: 100, cover: 170, rail: 210 };
const limits = { scale: [80, 160], cover: [110, 270], rail: [170, 280] };
type Prefs = typeof defaults;
type Key = keyof Prefs;
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));
function readPrefs() {
  const prefs = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.atlasDisplay || "{}");
    for (const k of Object.keys(prefs) as Key[]) {
      if (Number.isInteger(saved[k]))
        prefs[k] = clamp(saved[k], limits[k][0], limits[k][1]);
    }
  } catch {
    /* An invalid preference should not prevent startup. */
  }
  return prefs;
}

export function useDisplay() {
  const [prefs, setPrefs] = useState(readPrefs);
  const [width, setWidth] = useState(innerWidth);
  const [actual, setActual] = useState(100);
  const { scale, cover, rail } = prefs;
  useLayoutEffect(() => {
    let active = true;
    function sync() {
      setWidth(innerWidth);
      api.displayScale(scale).then((v) => {
        if (active) setActual(v);
      });
    }
    sync();
    window.addEventListener("resize", sync);
    return () => {
      active = false;
      window.removeEventListener("resize", sync);
    };
  }, [scale]);
  useEffect(() => {
    localStorage.atlasDisplay = JSON.stringify(prefs);
  }, [prefs]);
  function update(k: Key, value: number) {
    setPrefs((old) => ({
      ...old,
      [k]: clamp(value, limits[k][0], limits[k][1]),
    }));
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (!e.ctrlKey || e.altKey || e.isComposing) return;
      const plus = e.key === "+" || e.key === "=";
      if (!plus && e.key !== "-" && e.key !== "0") return;
      e.preventDefault();
      setPrefs((p) => ({
        ...p,
        scale:
          e.key === "0" ? 100 : clamp(p.scale + (plus ? 10 : -10), 80, 160),
      }));
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const side = Math.min(rail, Math.floor(width * 0.22));
  const pad = clamp(width * 0.0255, 24, 58);
  const gap = clamp(width * 0.0122, 12, 24);
  const columns = Math.max(
    2,
    Math.round((width - side - pad * 2 + gap) / (cover + gap)),
  );
  const style = {
    "--rail-size": side + "px",
    "--columns": columns,
    "--shelf-gap": gap + "px",
    "--ui-scale": actual / 100,
  } as CSSProperties;
  return {
    prefs,
    actual,
    side,
    columns,
    style,
    update,
    reset: () => setPrefs(defaults),
  };
}
type Display = ReturnType<typeof useDisplay>;
export function LayoutControls({ display: d }: { display: Display }) {
  const { prefs, actual, side, update } = d;
  const limited = actual !== prefs.scale;
  return (
    <>
      <div className="setting">
        <div>
          界面缩放
          <small>
            {limited
              ? "当前窗口已调整至 " + actual + "%，放大窗口后自动恢复"
              : "Ctrl 加减号调整，Ctrl 0 还原"}
          </small>
        </div>
        <div className="zoomStepper">
          <button
            aria-label="缩小界面"
            disabled={prefs.scale === 80}
            onClick={() => update("scale", prefs.scale - 10)}
          >
            <Minus />
          </button>
          <select
            aria-label="界面缩放"
            value={prefs.scale}
            onChange={(e) => update("scale", +e.target.value)}
          >
            {[80, 90, 100, 110, 120, 125, 130, 140, 150, 160, prefs.scale]
              .filter((v, i, a) => a.indexOf(v) === i)
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
          </select>
          <button
            aria-label="放大界面"
            disabled={prefs.scale === 160}
            onClick={() => update("scale", prefs.scale + 10)}
          >
            <Plus />
          </button>
        </div>
      </div>
      {(["cover", "rail"] as const).map((k) => {
        const isCover = k === "cover",
          label = isCover ? "封面大小" : "侧栏宽度";
        return (
          <div className="setting" key={k}>
            <label htmlFor={"display-" + k}>
              {label}
              <small>
                {isCover
                  ? "首页和馆藏自动调整列数"
                  : side === prefs.rail
                    ? "调整左侧导航占用的空间"
                    : "当前窗口已收窄至 " + side + " px"}
              </small>
            </label>
            <div className="displayRange">
              <input
                type="range"
                id={"display-" + k}
                aria-label={label}
                min={limits[k][0]}
                max={limits[k][1]}
                step={10}
                value={prefs[k]}
                onChange={(e) => update(k, +e.target.value)}
              />
              <output>{prefs[k]} px</output>
            </div>
          </div>
        );
      })}
      <button className="resetDisplay" onClick={d.reset}>
        <RotateCcw />
        恢复默认尺寸
      </button>
    </>
  );
}
export function ShelfPreview({
  display,
  works,
}: {
  display: Display;
  works: Work[];
}) {
  const { columns } = display;
  return (
    <div className="shelfPreview">
      <div className="previewHeading">
        <h3>封面预览</h3>
        <span>每行 {columns} 部</span>
      </div>
      <div className="miniShelf" aria-hidden="true">
        {Array.from({ length: columns }, (_, i) => {
          const w = works[i];
          return (
            <div key={i} style={w ? art(w, false, true) : {}}>
              {w && !w.cover && <span>{w.title}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
