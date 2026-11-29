import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { useParams } from 'react-router';
import type { TaskState } from '@cooperationai/core';
import type { GraphData, GraphTask } from '../api/contract.js';
import { useApi, useLoad } from '../api/use-api.js';
import { NotFound } from '../app/common.js';
import { useI18n } from '../i18n/i18n.js';
import { criticalEdges, layoutGraph, NODE_WIDTH, type GraphLayout } from './layout.js';
import './graph.css';

const TONE: Record<TaskState, string> = {
  merged: 'ok',
  done: 'ok',
  review: 'warn',
  repair: 'work',
  in_progress: 'work',
  ready: 'accent',
  waiting: 'wait',
  blocked: 'bad',
  proposed: 'wait',
};

const LEGEND: TaskState[] = [
  'ready',
  'in_progress',
  'review',
  'repair',
  'done',
  'merged',
  'waiting',
  'blocked',
];

const MIN_SCALE = 0.2;
const MAX_SCALE = 2.5;
/** Below this the box titles are too small to read. */
const READABLE_SCALE = 0.65;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Shortens a title to what fits in a box (the full title is in the accessible name and the panel). */
const fit = (text: string, max = 28) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

export function GraphPage() {
  const { t } = useI18n();
  const api = useApi();
  const { projectId = '' } = useParams();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!projectId) return;
    return api.subscribeEvents(projectId, () => setRevision((r) => r + 1));
  }, [api, projectId]);

  const loaded = useLoad(`graph:${projectId}:${revision}`, () => api.getGraph(projectId));
  // Keep the previous graph during live refreshes, so the view does not flash.
  const [graph, setGraph] = useState<{ projectId: string; data: GraphData } | null>(null);
  useEffect(() => {
    if (loaded.state === 'ready' && loaded.data) setGraph({ projectId, data: loaded.data });
  }, [loaded, projectId]);
  const current = graph?.projectId === projectId ? graph.data : null;

  useEffect(() => {
    if (current)
      document.title = `${t('graph.title', { name: current.projectName })} · ${t('app.name')}`;
  }, [current, t]);

  if (!current) {
    if (loaded.state === 'loading') return <p role="status">{t('app.loading')}</p>;
    if (loaded.state === 'error')
      return <p role="alert">{t('app.error', { message: loaded.message })}</p>;
    return <NotFound id={projectId} />;
  }
  return <GraphView data={current} />;
}

function GraphView({ data }: { data: GraphData }) {
  const { t } = useI18n();
  const [showMerged, setShowMerged] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const tasks = useMemo(
    () =>
      data.tasks.filter((task) => showMerged || task.state !== 'merged' || task.kind === 'epic'),
    [data.tasks, showMerged],
  );
  const layout = useMemo(() => layoutGraph(tasks), [tasks]);
  const byId = useMemo(() => new Map(data.tasks.map((task) => [task.id, task])), [data.tasks]);
  const critical = useMemo(() => new Set(data.criticalPath), [data.criticalPath]);
  const criticalLinks = useMemo(() => criticalEdges(data.criticalPath), [data.criticalPath]);

  return (
    <article className="graph-view">
      <h1>{t('graph.title', { name: data.projectName })}</h1>
      <p className="muted">{t('graph.description')}</p>
      {layout.nodes.length === 0 ? (
        <p className="muted">{t('graph.empty')}</p>
      ) : (
        <div className="graph-layout">
          <Canvas
            layout={layout}
            byId={byId}
            critical={critical}
            criticalLinks={criticalLinks}
            selected={selected}
            onSelect={setSelected}
            showMerged={showMerged}
            onShowMerged={setShowMerged}
          />
          {selected && byId.get(selected) && (
            <Details
              task={byId.get(selected) as GraphTask}
              all={data.tasks}
              critical={critical.has(selected)}
              onClose={() => setSelected(null)}
            />
          )}
        </div>
      )}
      <Legend />
    </article>
  );
}

interface CanvasProps {
  layout: GraphLayout;
  byId: Map<string, GraphTask>;
  critical: Set<string>;
  criticalLinks: Set<string>;
  selected: string | null;
  onSelect: (id: string) => void;
  showMerged: boolean;
  onShowMerged: (value: boolean) => void;
}

function Canvas({
  layout,
  byId,
  critical,
  criticalLinks,
  selected,
  onSelect,
  showMerged,
  onShowMerged,
}: CanvasProps) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  /** The whole graph in view (centred), however small that makes it. */
  const fitToScreen = useCallback(() => {
    const width = box.current?.clientWidth ?? layout.width;
    const height = box.current?.clientHeight ?? layout.height;
    const scale = clamp(Math.min(width / layout.width, height / layout.height, 1), MIN_SCALE, 1);
    setView({ scale, x: Math.max(0, (width - layout.width * scale) / 2), y: 0 });
  }, [layout.width, layout.height]);

  // First view: the whole graph when it fits at a readable size; a big plan starts readable at
  // the first columns instead (pan, zoom or "Fit to the screen" for the rest).
  useEffect(() => {
    const width = box.current?.clientWidth ?? layout.width;
    const height = box.current?.clientHeight ?? layout.height;
    const fitScale = Math.min(width / layout.width, height / layout.height, 1);
    if (fitScale >= READABLE_SCALE) fitToScreen();
    else setView({ scale: READABLE_SCALE, x: 0, y: 0 });
  }, [fitToScreen, layout.width, layout.height]);

  const zoom = (factor: number, cx?: number, cy?: number) =>
    setView((v) => {
      const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
      const ox = cx ?? (box.current?.clientWidth ?? 0) / 2;
      const oy = cy ?? (box.current?.clientHeight ?? 0) / 2;
      // Zoom around the point under the cursor (or the centre).
      return {
        scale,
        x: ox - ((ox - v.x) * scale) / v.scale,
        y: oy - ((oy - v.y) * scale) / v.scale,
      };
    });

  const onWheel = (event: WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX - rect.left, event.clientY - rect.top);
  };
  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if ((event.target as Element).closest('.gnode')) return;
    drag.current = { x: event.clientX, y: event.clientY, px: view.x, py: view.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (d) setView((v) => ({ ...v, x: d.px + event.clientX - d.x, y: d.py + event.clientY - d.y }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  /** Keeps a task reached with Tab inside the visible area. */
  const reveal = (x: number, y: number, w: number, h: number) =>
    setView((v) => {
      const width = box.current?.clientWidth ?? 0;
      const height = box.current?.clientHeight ?? 0;
      const left = v.x + x * v.scale;
      const top = v.y + y * v.scale;
      const inside =
        left >= 0 && top >= 0 && left + w * v.scale <= width && top + h * v.scale <= height;
      return inside
        ? v
        : { ...v, x: width / 2 - (x + w / 2) * v.scale, y: height / 2 - (y + h / 2) * v.scale };
    });

  const onKey = (event: KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(id);
    }
  };

  return (
    <div className="graph-canvas-wrap">
      <div className="graph-controls" role="group" aria-label={t('graph.controls')}>
        <button type="button" onClick={() => zoom(1.25)}>
          {t('graph.zoomIn')}
        </button>
        <button type="button" onClick={() => zoom(1 / 1.25)}>
          {t('graph.zoomOut')}
        </button>
        <button type="button" onClick={fitToScreen}>
          {t('graph.fit')}
        </button>
        <label className="field">
          <input
            type="checkbox"
            checked={showMerged}
            onChange={(e) => onShowMerged(e.target.checked)}
          />
          <span>{t('graph.showMerged')}</span>
        </label>
      </div>
      <div className="graph-canvas" ref={box}>
        <svg
          role="group"
          aria-label={t('graph.canvas', { count: layout.nodes.length })}
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <defs>
            <marker
              id="arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className="arrow" />
            </marker>
            <marker
              id="arrow-critical"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className="arrow critical" />
            </marker>
          </defs>
          <g
            data-testid="graph-content"
            transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
          >
            {layout.frames.map((frame) => (
              <g key={`${frame.epicId}:${frame.layer}`} className="gframe">
                <rect x={frame.x} y={frame.y} width={frame.width} height={frame.height} rx={10} />
                <text x={frame.x + 10} y={frame.y + 15}>
                  {t('graph.epic', { id: frame.epicId })}
                </text>
              </g>
            ))}
            {layout.edges.map((edge) => {
              const isCritical = criticalLinks.has(`${edge.from}>${edge.to}`);
              const related = selected !== null && (edge.from === selected || edge.to === selected);
              return (
                <path
                  key={`${edge.from}>${edge.to}`}
                  d={edge.path}
                  className={`gedge${isCritical ? ' critical' : ''}${related ? ' related' : ''}`}
                  markerEnd={`url(#${isCritical ? 'arrow-critical' : 'arrow'})`}
                />
              );
            })}
            {layout.nodes.map((node) => {
              const task = byId.get(node.id);
              if (!task) return null;
              const onPath = critical.has(node.id);
              const label = t(onPath ? 'graph.nodeCritical' : 'graph.node', {
                id: task.id,
                title: task.title,
                state: t(`progress.state.${task.state}`),
              });
              return (
                <g
                  key={node.id}
                  data-task={node.id}
                  className={`gnode tone-${TONE[task.state]}${onPath ? ' critical' : ''}${selected === node.id ? ' selected' : ''}${task.state === 'merged' ? ' merged' : ''}`}
                  transform={`translate(${node.x} ${node.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={selected === node.id}
                  onClick={() => onSelect(node.id)}
                  onKeyDown={(event) => onKey(event, node.id)}
                  onFocus={() => reveal(node.x, node.y, node.width, node.height)}
                >
                  <rect width={node.width} height={node.height} rx={8} />
                  <text x={12} y={22} className="gnode-id">
                    {task.id}
                  </text>
                  <text x={NODE_WIDTH - 12} y={22} className="gnode-state" textAnchor="end">
                    {t(`progress.state.${task.state}`)}
                  </text>
                  <text x={12} y={44} className="gnode-title">
                    {fit(task.title)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}

function Details({
  task,
  all,
  critical,
  onClose,
}: {
  task: GraphTask;
  all: GraphTask[];
  critical: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [task.id]);
  const unblocks = all
    .filter((other) => other.dependsOn.includes(task.id))
    .map((other) => other.id);
  return (
    <aside className="graph-details" aria-label={t('graph.details')}>
      <h2 ref={heading} tabIndex={-1}>
        {task.id} {task.title}
      </h2>
      <p>
        <span className={`chip chip-${TONE[task.state]}`}>{t(`progress.state.${task.state}`)}</span>
      </p>
      <ul className="graph-facts">
        {critical && <li>{t('graph.critical')}</li>}
        <li>
          {task.dependsOn.length
            ? t('graph.dependsOn', { ids: task.dependsOn.join(', ') })
            : t('graph.dependsOnNothing')}
        </li>
        <li>
          {unblocks.length
            ? t('graph.unblocks', { ids: unblocks.join(', ') })
            : t('graph.unblocksNothing')}
        </li>
        {task.estimate && <li>{t('graph.estimate', { estimate: task.estimate })}</li>}
        {task.area && <li>{t('graph.area', { area: task.area })}</li>}
        {task.author && <li>{t('graph.author', { name: task.author })}</li>}
        {task.reviewer && <li>{t('graph.reviewer', { name: task.reviewer })}</li>}
      </ul>
      <button type="button" onClick={onClose}>
        {t('graph.close')}
      </button>
    </aside>
  );
}

function Legend() {
  const { t } = useI18n();
  return (
    <section className="graph-legend" aria-label={t('graph.legend')}>
      <ul>
        {LEGEND.map((state) => (
          <li key={state}>
            <span className={`swatch tone-${TONE[state]}`} aria-hidden="true" />{' '}
            {t(`progress.state.${state}`)}
          </li>
        ))}
        <li>
          <span className="swatch critical" aria-hidden="true" /> {t('graph.legendCritical')}
        </li>
      </ul>
    </section>
  );
}
