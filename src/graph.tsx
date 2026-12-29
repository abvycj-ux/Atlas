import { useState, useLayoutEffect, useRef, useMemo } from "react";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCollide,
  forceX,
  forceY,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from "d3-force";
import {
  Plus,
  Minus,
  LocateFixed,
  ArrowUpRight,
  Link2,
  Sparkles,
} from "lucide-react";
import { Library, Work, art, kinds, tones, related } from "./model";
type Node = SimulationNodeDatum & { w: Work; r: number };
type Edge = SimulationLinkDatum<Node> & { reason: string };
export function Graph({
  d,
  initial,
  open,
  relate,
  discover,
  motion,
}: {
  d: Library;
  initial?: string;
  open: (w: Work) => void;
  relate: (w: Work) => void;
  discover: (w?: Work) => void;
  motion: boolean;
}) {
  const [id, pick] = useState(initial || d.works[0].id),
    [local, L] = useState(!!initial);
  const active = d.works.find((x) => x.id === id) || d.works[0];
  const box = useRef<HTMLDivElement>(null),
    plane = useRef<HTMLDivElement>(null);
  const camera = useRef({ z: 1, x: 0, y: 0 });
  const percent = useRef<HTMLSpanElement>(null);
  // Don't rebuild every node and link as the viewport moves. React only needs
  // to know when labels or higher resolution images become visible.
  const [level, setLevel] = useState(0);
  const previousLevel = useRef(0);
  const neighbors = useMemo(
    () => new Map(related(d, active).map((x) => [x.work.id, x.link.reason])),
    [d, active],
  );
  const focus = local ? active.id : "";
  const graph = useMemo(() => {
    const subset = focus
      ? d.works.filter((x) => x.id === focus || neighbors.has(x.id))
      : d.works;
    const nodes: Node[] = subset.map((w) => ({
      w,
      r:
        w.id === focus
          ? 62
          : subset.length > 50
            ? 22
            : subset.length > 15
              ? 32
              : 46,
    }));
    const map = new Map(nodes.map((n) => [n.w.id, n]));
    const edges: Edge[] = d.links
      .filter((l) => map.has(l.a) && map.has(l.b))
      .map((l) => ({
        source: map.get(l.a)!,
        target: map.get(l.b)!,
        reason: l.reason,
      }));
    const center = map.get(focus);
    if (center) {
      center.fx = 0;
      center.fy = 0;
    }
    const sim = forceSimulation(nodes)
      .force(
        "collide",
        forceCollide<Node>((n) => n.r + 27),
      )
      .force("charge", forceManyBody().strength(-750))
      .force("x", forceX().strength(0.06))
      .force("y", forceY().strength(0.1))
      .force(
        "link",
        forceLink<Node, Edge>(edges)
          .distance(focus ? 258 : 177)
          .strength(0.32),
      )
      .stop();
    sim.tick(nodes.length > 600 ? 12 : nodes.length > 200 ? 28 : 90);
    sim.alphaMin(0.006).alphaDecay(0.095);
    return { nodes, edges, sim };
  }, [d, focus]);
  function move(x: number, y: number, z: number) {
    camera.current = { x, y, z };
    if (plane.current)
      plane.current.style.transform =
        "translate(" + x + "px," + y + "px) scale(" + z + ")";
    if (percent.current)
      percent.current.textContent = Math.round(z * 100) + "%";
    const radius = graph.nodes.length > 50 ? 22 : 32;
    const next = (z > 0.66 ? 1 : 0) | (radius * z >= 55 ? 2 : 0);
    if (next !== previousLevel.current) {
      previousLevel.current = next;
      setLevel(next);
    }
  }
  function fit() {
    const b = box.current!,
      xs = graph.nodes.map((n) => Math.abs(n.x!) + n.r + 52),
      ys = graph.nodes.map((n) => Math.abs(n.y!) + n.r + 45);
    move(
      0,
      0,
      Math.min(
        1.25,
        b.clientWidth / (2 * Math.max(...xs)),
        b.clientHeight / (2 * Math.max(...ys)),
      ),
    );
  }
  useLayoutEffect(() => {
    const { nodes, edges, sim } = graph;
    const items = plane.current!.querySelectorAll<HTMLElement>(".node"),
      lines = plane.current!.querySelectorAll("line"),
      labels = plane.current!.querySelectorAll<SVGTextElement>("text");
    function draw() {
      nodes.forEach(
        ({ x, y }, i) =>
          (items[i].style.transform =
            "translate(-50%,-50%) translate(" + x + "px," + y + "px)"),
      );
      edges.forEach(({ source, target }, i) => {
        const a = source as Node,
          b = target as Node;
        const line = lines[i];
        line.x1.baseVal.value = a.x!;
        line.x2.baseVal.value = b.x!;
        line.y1.baseVal.value = a.y!;
        line.y2.baseVal.value = b.y!;
        labels[i]?.setAttribute(
          "transform",
          "translate(" + (a.x! + b.x!) / 2 + " " + (a.y! + b.y!) / 2 + ")",
        );
      });
    }
    draw();
    sim.on("tick", draw);
    function visibility() {
      if (document.hidden) sim.stop();
      else if (motion && sim.alpha() > sim.alphaMin()) sim.restart();
    }
    document.addEventListener("visibilitychange", visibility);
    fit();
    const obs = new ResizeObserver(fit);
    obs.observe(box.current!);
    return () => {
      obs.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      sim.stop().on("tick", null);
    };
  }, [graph, motion]);
  const drag = useRef<{
    x: number;
    y: number;
    node?: Node;
    moved: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    if (!motion || graph.nodes.length < 200) return;
    graph.sim.alpha(0.12).alphaDecay(0.095).alphaMin(0.006).restart();
    return () => {
      graph.sim.stop();
    };
  }, [graph, motion]);
  function scale(k: number, clientX?: number, clientY?: number) {
    const { x, y, z } = camera.current;
    const rect = box.current!.getBoundingClientRect();
    const px = clientX === undefined ? 0 : clientX - rect.left - rect.width / 2;
    const py = clientY === undefined ? 0 : clientY - rect.top - rect.height / 2;
    const zoom = Math.min(3, Math.max(0.04, k * z));
    move(px + ((x - px) * zoom) / z, py + ((y - py) * zoom) / z, zoom);
  }
  return (
    <section className="graph">
      <div className="ghead">
        <h2>关系图谱</h2>
        <button
          aria-label="全馆图谱"
          className={!local ? "primary" : ""}
          onClick={() => L(false)}
        >
          全部馆藏
        </button>
        <button className={local ? "primary" : ""} onClick={() => L(true)}>
          局部关系
        </button>
        <i />
        <small>
          {graph.nodes.length} 部作品 · {graph.edges.length} 条关联
        </small>
        <button
          className="glass aiTrigger"
          onClick={() => discover(local ? active : undefined)}
        >
          <Sparkles />
          AI 发现关联
        </button>
      </div>
      <div
        ref={box}
        className="viewport"
        onWheel={(e) => {
          if (e.deltaY)
            scale(e.deltaY > 0 ? 1 / 1.12 : 1.12, e.clientX, e.clientY);
        }}
        onPointerDown={(e) => {
          const item = (e.target as Element).closest<HTMLElement>(".node");
          const node = item
            ? graph.nodes[Number(item.dataset.index)]
            : undefined;
          drag.current = { x: e.clientX, y: e.clientY, node, moved: false };
          (item || box.current!).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = drag.current;
          if (!p) return;
          const dx = e.clientX - p.x,
            dy = e.clientY - p.y;
          if (!p.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
          p.moved = true;
          p.x = e.clientX;
          p.y = e.clientY;
          const n = p.node;
          const view = camera.current;
          if (n) {
            n.fx = (n.fx ?? n.x!) + dx / view.z;
            n.fy = (n.fy ?? n.y!) + dy / view.z;
            graph.sim.alpha(motion ? 0.28 : 0.002).restart();
          } else move(view.x + dx, view.y + dy, view.z);
        }}
        onLostPointerCapture={() => {
          const p = drag.current;
          if (p?.node && p.moved) {
            const n = p.node;
            if (n.w.id !== focus) {
              n.fx = null;
              n.fy = null;
            } else n.fx = n.fy = 0;
            graph.sim.alpha(motion ? 0.34 : 0.002).restart();
          }
          drag.current = null;
        }}
        onPointerUp={() => {
          const p = drag.current;
          if (p?.node && !p.moved) pick(p.node.w.id);
        }}
      >
        <div ref={plane} className="plane">
          <svg
            width="1"
            height="1"
            style={{ overflow: "visible", position: "absolute" }}
          >
            {graph.edges.map((l, i) => (
              <line
                key={i}
                stroke={
                  [(l.source as Node).w.id, (l.target as Node).w.id].includes(
                    id,
                  )
                    ? "#c1a6fa"
                    : "#606789"
                }
                strokeWidth="1.3"
              />
            ))}
            {local &&
              graph.edges.map((l, i) => (
                <text
                  key={i}
                  textAnchor="middle"
                  fill="#dfd5fb"
                  stroke="#0d0f19"
                  strokeWidth="6"
                  paintOrder="stroke"
                  fontSize="12"
                >
                  {l.reason.split(" · ")[0].slice(0, 12)}
                </text>
              ))}
          </svg>
          {graph.nodes.map(({ w, r }, i) => (
            <button
              key={w.id}
              data-index={i}
              data-work={w.id}
              className={"node " + (active.id === w.id ? "selected" : "")}
              style={{
                ...art(
                  w,
                  false,
                  graph.nodes.length > 35 &&
                    !(level & 2) &&
                    w.id !== focus &&
                    w.id !== active.id,
                ),
                width: 2 * r,
                height: 2 * r,
                borderColor: tones[kinds.indexOf(w.kind)],
              }}
              title={w.title + " " + (neighbors.get(w.id) || "")}
              onDoubleClick={() => open(w)}
              onKeyDown={(e) => {
                if (e.key === "Enter") pick(w.id);
              }}
            >
              {!w.cover && w.title.slice(0, 2)}
              {(!!(level & 1) || local || w.id === active.id) && (
                <span>{w.title}</span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="gfoot">
        <div className="legend">
          {kinds
            .filter((k) => d.works.some((w) => w.kind === k))
            .map((k) => (
              <small key={k}>
                <em style={{ background: tones[kinds.indexOf(k)] }} />
                {k}
              </small>
            ))}
        </div>
        <div className="glass bar">
          <strong>{active.title}</strong>
          <button onClick={() => open(active)}>
            详情
            <ArrowUpRight />
          </button>
          <button onClick={() => relate(active)}>
            <Link2 />
            建立关联
          </button>
        </div>
        <div className="bar">
          <button title="缩小" onClick={() => scale(0.85)}>
            <Minus />
          </button>
          <span ref={percent} />
          <button title="放大" onClick={() => scale(1.16)}>
            <Plus />
          </button>
          <button title="居中" onClick={fit}>
            <LocateFixed />
          </button>
        </div>
      </div>
    </section>
  );
}
