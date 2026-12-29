import React, { useEffect, useMemo, useRef, useState } from 'react';
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation } from 'd3-force';

const WIDTH = 820;
const HEIGHT = 520;
const START = { x: 0, y: 0, pitch: -0.18, yaw: 0.38, zoom: 1 };

function makeLayout(nodes, edges, viewWidth) {
  if (!nodes.length) return [];
  const points = nodes.map(({ id }, index) => ({ id, z: nodes.length === 1 ? 0 : Math.sin(index * 2.4) * 100 }));
  const links = edges.map(({ source, target }) => ({ source, target }));
  const simulation = forceSimulation(points)
    .force('links', forceLink(links).id(point => point.id).distance(140))
    .force('charge', forceManyBody().strength(-300))
    .force('spacing', forceCollide(36))
    .force('center', forceCenter())
    .stop();
  simulation.tick(120);
  const scale = Math.min(1.5, (viewWidth / 2 - 82) / Math.max(1, ...points.map(point => Math.abs(point.x))),
    186 / Math.max(1, ...points.map(point => Math.abs(point.y))));
  return points.map(point => ({ ...point, x: point.x * scale, y: point.y * scale }));
}

export function GraphViewport({ nodes, edges, layoutEdges, selectedId, onSelect, spatial, colors }) {
  const [camera, setCamera] = useState(START);
  const [viewWidth, setViewWidth] = useState(WIDTH);
  const [depthBlend, setDepthBlend] = useState(spatial ? 1 : 0);
  const [arrival, setArrival] = useState(1);
  const blend = useRef(spatial ? 1 : 0);
  const drag = useRef(null);
  const svg = useRef(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (height) setViewWidth(Math.max(410, Math.min(WIDTH, Math.round(width * HEIGHT / height))));
    });
    observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const target = spatial ? 1 : 0;
    const start = blend.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || target === start) {
      setDepthBlend(target);
      blend.current = target;
      return;
    }
    const time = performance.now();
    let frame;
    const transition = now => {
      const progress = Math.min(1, (now - time) / 380);
      blend.current = start + (target - start) * (1 - (1 - progress) ** 3);
      setDepthBlend(blend.current);
      if (progress < 1) frame = requestAnimationFrame(transition);
    };
    frame = requestAnimationFrame(transition);
    return () => cancelAnimationFrame(frame);
  }, [spatial]);

  useEffect(() => {
    if (nodes.length > 75 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    let frame;
    const enter = now => {
      const progression = Math.min(1, (now - start) / 1200);
      setArrival(1 - (1 - progression) ** 3);
      if (progression < 1) frame = requestAnimationFrame(enter);
    };
    setArrival(0);
    frame = requestAnimationFrame(enter);
    return () => cancelAnimationFrame(frame);
  }, []);

  const layout = useMemo(() => makeLayout(nodes, layoutEdges, viewWidth), [nodes, layoutEdges, viewWidth]);
  const nodeMap = useMemo(() => new Map(nodes.map(node => [node.id, node])), [nodes]);
  const activeNeighbors = new Set([selectedId]);
  for (const edge of edges) {
    if (edge.source === selectedId) activeNeighbors.add(edge.target);
    if (edge.target === selectedId) activeNeighbors.add(edge.source);
  }

  const yaw = depthBlend * (camera.yaw - (1 - arrival) * 1.2);
  const pitch = depthBlend * camera.pitch;
  const projected = layout.map(point => {
    const z = depthBlend * point.z;
    const x = point.x * Math.cos(yaw) + z * Math.sin(yaw);
    const depth = z * Math.cos(yaw) - point.x * Math.sin(yaw);
    const y = point.y * Math.cos(pitch) - depth * Math.sin(pitch);
    const perspective = 850 / (850 - (depth * Math.cos(pitch) + point.y * Math.sin(pitch)));
    return { id: point.id, depth, scale: perspective, x: x * perspective, y: y * perspective };
  }).sort((a, b) => a.depth - b.depth);
  const coordinates = new Map(projected.map(point => [point.id, point]));
  const labels = new Map();
  const labelBoxes = [];
  const labelLimit = viewWidth < 560 ? 19 : 30;
  const orderedPoints = [...projected].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId));
  for (const point of orderedPoints) {
    const title = nodeMap.get(point.id).title;
    const label = title.length > labelLimit ? `${title.slice(0, labelLimit - 1)}…` : title;
    const selected = point.id === selectedId;
    const show = selected || (!selectedId && nodes.length < 32) ||
      (activeNeighbors.has(point.id) && activeNeighbors.size < 18);
    const halfWidth = label.length * (viewWidth < 560 ? 4.7 : 4);
    const radius = (nodes.length > 65 ? 6 : 10) * point.scale + (selected ? 4 : 0);
    const box = [radius + 21, -radius - 8].map(offset => ({
      offset, x: point.x - halfWidth, y: point.y + offset - 14, width: halfWidth * 2, height: 17
    })).find(candidate => !labelBoxes.some(used =>
      candidate.x < used.x + used.width && used.x < candidate.x + candidate.width &&
      candidate.y < used.y + used.height && used.y < candidate.y + candidate.height
    ));
    if (show && box) labelBoxes.push(box);
    labels.set(point.id, { text: label, y: box?.offset ?? radius + 21, visible: show && Boolean(box), radius });
  }

  function zoomBy(factor) {
    setCamera(value => ({ ...value, zoom: Math.max(0.45, Math.min(3, value.zoom * factor)) }));
  }

  function startDrag(event) {
    if (event.button !== 0 || event.target.closest('.map-node')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function moveDrag(event) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (!active.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    active.x = event.clientX;
    active.y = event.clientY;
    active.moved = true;
    const bounds = svg.current.getBoundingClientRect();
    const scale = Math.min(bounds.width / viewWidth, bounds.height / HEIGHT);
    setCamera(value => spatial && !event.shiftKey
      ? { ...value, yaw: value.yaw + dx * 0.008, pitch: Math.max(-1.4, Math.min(1.4, value.pitch + dy * 0.008)) }
      : { ...value, x: value.x + dx / scale, y: value.y + dy / scale });
  }

  function endDrag(event) {
    if (drag.current?.id !== event.pointerId) return;
    if (!drag.current.moved && event.type === 'pointerup') onSelect(null);
    drag.current = null;
  }

  function reset() {
    setCamera(START);
  }

  return (
    <div className="graph-stage">
      <svg ref={svg} className="graph-svg" viewBox={`0 0 ${viewWidth} ${HEIGHT}`} aria-label="Interactive note map"
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <defs>
          <radialGradient id="graph-node-fill" cx="33%" cy="27%">
            <stop stopColor="#f0e5ff" />
            <stop offset=".45" stopColor="#c19bff" />
            <stop offset="1" stopColor="#744bd7" />
          </radialGradient>
        </defs>
        <g transform={`translate(${viewWidth / 2 + camera.x} ${HEIGHT / 2 + camera.y}) scale(${camera.zoom * (0.7 + 0.3 * arrival)})`} opacity={0.33 + arrival * 0.67}>
          {edges.map(edge => {
            const a = coordinates.get(edge.source);
            const b = coordinates.get(edge.target);
            const active = edge.source === selectedId || edge.target === selectedId;
            return <line key={edge.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={colors[edge.type]} strokeWidth={active ? 2 : 1.25}
              strokeDasharray={edge.type === 'content-mention' ? '4 5' : undefined}
              opacity={selectedId && !active ? 0.14 : 0.68} vectorEffect="non-scaling-stroke" />;
          })}
          {projected.map(point => {
            const node = nodeMap.get(point.id);
            const selected = node.id === selectedId;
            const dimmed = selectedId && !activeNeighbors.has(node.id);
            const label = labels.get(node.id);
            const { radius } = label;
            return (
              <g key={node.id} className={`map-node${selected ? ' selected' : ''}${dimmed ? ' dimmed' : ''}`}
                transform={`translate(${point.x} ${point.y})`} role="button" tabIndex={0} aria-label={node.title}
                aria-pressed={selected} onClick={() => onSelect(node.id)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(node.id);
                  }
                }}>
                <title>{node.title}</title>
                <circle r={radius + 13} fill="transparent" className="node-hit" />
                <circle r={radius + 7} fill="#9871f7" opacity={selected ? '.27' : '.12'} className="node-halo" />
                <circle r={radius} fill="url(#graph-node-fill)" stroke={selected ? '#f0deff' : '#b693fa'} strokeWidth="1" />
                <text className={label.visible ? 'map-node-label visible' : 'map-node-label'} textAnchor="middle" y={label.y}>
                  {label.text}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="graph-stage-meta"><span /> {spatial ? 'Spatial view' : '2D view'}</div>
      <div className="graph-zoom" aria-label="Map controls">
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.25)} disabled={camera.zoom >= 3}>+</button>
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(0.8)} disabled={camera.zoom <= 0.45}>−</button>
        <button type="button" title="Reset view" aria-label="Reset view" onClick={reset}>⌖</button>
        {spatial && <button type="button" title="Rotate view" aria-label="Rotate view"
          onClick={() => setCamera(value => ({ ...value, yaw: value.yaw + Math.PI / 8 }))}>↻</button>}
      </div>
      <p className="graph-stage-help">{spatial ? 'Drag to rotate · Shift + drag to pan' : 'Drag to pan · Select a note to explore'}</p>
    </div>
  );
}
