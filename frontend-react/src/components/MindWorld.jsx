import React, { useEffect, useRef } from 'react';
import './mindWorld.css';

const TAU = Math.PI * 2;
const TONES = ['162, 128, 255', '101, 224, 216', '238, 198, 255'];
const COUNT = 98;
const POINTS = Array.from({ length: COUNT }, (_, index) => {
  const y = 1 - 2 * (index + 0.5) / COUNT;
  const ring = Math.sqrt(1 - y * y);
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  const radius = 0.91 + 0.18 * Math.sin(index * 11.76);
  return {
    x: Math.cos(angle) * ring * radius,
    y: y * radius,
    z: Math.sin(angle) * ring * radius,
    tone: index % 7 === 0 ? 1 : index % 5 === 0 ? 2 : 0
  };
});

const LINKS = POINTS.flatMap((point, from) =>
  POINTS.flatMap((other, to) => {
    if (to <= from) return [];
    const distance = Math.hypot(point.x - other.x, point.y - other.y, point.z - other.z);
    return distance < 0.39 ? [{ from, to }] : [];
  })
);

const STARS = Array.from({ length: 66 }, (_, index) => ({
  x: (Math.sin(index * 13.79 + 3) * 4153.1) % 1,
  y: (Math.sin(index * 9.67 + 1) * 8341.9) % 1,
  size: index % 8 === 0 ? 1.45 : 0.7
}));

function project(point, angle, tilt, radius, cx, cy) {
  const x = point.x * Math.cos(angle) + point.z * Math.sin(angle);
  const depth = point.z * Math.cos(angle) - point.x * Math.sin(angle);
  const y = point.y * Math.cos(tilt) - depth * Math.sin(tilt);
  const z = depth * Math.cos(tilt) + point.y * Math.sin(tilt);
  const scale = 4.3 / (4.3 - z);
  return { x: cx + x * radius * scale, y: cy + y * radius * scale, z, scale };
}

function paintScene(ctx, width, height, time, entry, pointer) {
  ctx.clearRect(0, 0, width, height);
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width * 0.34, height * 0.37) * (0.63 + entry * 0.37);
  if (radius <= 0) return;
  const yaw = 0.48 + time * 0.22 + (1 - entry) * -1.46 + pointer.x * 0.26;
  const pitch = -0.25 + pointer.y * 0.22;
  const xy = point => project(point, yaw, pitch, radius, cx, cy);
  ctx.globalAlpha = entry;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.8);
  glow.addColorStop(0, 'rgba(106, 61, 228, .27)');
  glow.addColorStop(0.42, 'rgba(76, 39, 176, .16)');
  glow.addColorStop(1, 'rgba(45, 25, 121, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  STARS.forEach((star, index) => {
    const opacity = 0.15 + 0.22 * (0.5 + Math.sin(index + time * 0.65) / 2);
    ctx.fillStyle = `rgba(185, 170, 249, ${opacity})`;
    ctx.fillRect(cx + star.x * width / 2, cy + star.y * height / 2, star.size, star.size);
  });

  for (let orbit = 0; orbit < 3; orbit++) {
    const roll = orbit * 1.03;
    const track = t => xy({ x: 1.32 * Math.cos(t), y: 1.32 * Math.sin(t) * Math.sin(roll), z: 1.32 * Math.sin(t) * Math.cos(roll) });
    ctx.beginPath();
    for (let step = 0; step <= 56; step++) {
      const dot = track(step / 56 * TAU);
      if (step === 0) ctx.moveTo(dot.x, dot.y);
      else ctx.lineTo(dot.x, dot.y);
    }
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = orbit === 1 ? 'rgba(105, 212, 223, .23)' : 'rgba(170, 146, 255, .25)';
    ctx.stroke();
    const satellite = track(time * (orbit % 2 ? -0.47 : 0.55) + orbit * 2.1);
    ctx.beginPath();
    ctx.arc(satellite.x, satellite.y, 2.2 * satellite.scale, 0, TAU);
    ctx.fillStyle = orbit === 1 ? '#a2fff1' : '#f2dfff';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 11;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  const projected = POINTS.map(point => ({ ...xy(point), tone: point.tone }));
  LINKS.forEach(({ from, to }) => {
    const a = projected[from];
    const b = projected[to];
    const depth = (a.z + b.z + 2.2) / 4.4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = 0.7 + depth * 0.46;
    ctx.strokeStyle = `rgba(${TONES[a.tone || b.tone]}, ${0.09 + depth * 0.35})`;
    ctx.stroke();
  });
  projected.sort((a, b) => a.z - b.z).forEach(point => {
    const depth = (point.z + 1.1) / 2.2;
    ctx.beginPath();
    ctx.arc(point.x, point.y, (1 + depth * 1.4) * point.scale, 0, TAU);
    ctx.fillStyle = `rgba(${TONES[point.tone]}, ${0.32 + depth * 0.64})`;
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = depth * 9;
    ctx.fill();
  });
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

export function MindWorld({ className = '' }) {
  const canvas = useRef(null);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: 0, y: 0 };
    const aim = { x: 0, y: 0 };
    let width = 0;
    let height = 0;
    let frame = 0;
    let elapsed = 0;
    let previous = 0;
    let visible = true;

    const draw = () => {
      const time = reduced.matches ? 0 : elapsed;
      paintScene(ctx, width, height, time, reduced.matches ? 1 : 1 - (1 - Math.min(elapsed / 1.7, 1)) ** 3, pointer);
    };
    const animate = now => {
      frame = 0;
      if (previous) elapsed += Math.min(50, now - previous) / 1000;
      previous = now;
      pointer.x += (aim.x - pointer.x) * 0.06;
      pointer.y += (aim.y - pointer.y) * 0.06;
      draw();
      if (elapsed < 4.8) frame = requestAnimationFrame(animate);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
      if (!reduced.matches && visible && elapsed < 4.8 && !document.hidden) frame = requestAnimationFrame(animate);
      else draw();
    };
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.round(width * pixelRatio);
      element.height = Math.round(height * pixelRatio);
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      draw();
    });
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const pointAt = event => {
      const bounds = element.getBoundingClientRect();
      aim.x = Math.max(-1, Math.min(1, (event.clientX - bounds.left - bounds.width / 2) / (bounds.width / 2)));
      aim.y = Math.max(-1, Math.min(1, (event.clientY - bounds.top - bounds.height / 2) / (bounds.height / 2)));
    };
    const stopPointer = () => { aim.x = 0; aim.y = 0; };
    resize.observe(element);
    intersection.observe(element);
    element.addEventListener('pointermove', pointAt);
    element.addEventListener('pointerleave', stopPointer);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      element.removeEventListener('pointermove', pointAt);
      element.removeEventListener('pointerleave', stopPointer);
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return <canvas ref={canvas} className={`mind-world ${className}`} aria-hidden="true" />;
}
