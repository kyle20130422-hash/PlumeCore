/* PlumeCore 形狀幾何工具：2D 自訂碰撞輪廓與可供 3D 擠出使用的共用輪廓資料 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PlumeShapeGeometry = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const clone = value => JSON.parse(JSON.stringify(value));

  function defaultRect() {
    return {
      version: 1,
      points: [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],
      edges: [{type:'line'},{type:'line'},{type:'line'},{type:'line'}]
    };
  }

  function normalizeShape(shape) {
    if (!shape || !Array.isArray(shape.points) || shape.points.length < 3) return defaultRect();
    const points = shape.points.map(p => ({x: clamp(Number(p.x) || 0, -0.5, 1.5), y: clamp(Number(p.y) || 0, -0.5, 1.5)}));
    const edges = points.map((_, i) => {
      const edge = Array.isArray(shape.edges) ? shape.edges[i] : null;
      if (edge && edge.type === 'curve') return {
        type:'curve',
        cx: clamp(Number(edge.cx) || 0, -0.5, 1.5),
        cy: clamp(Number(edge.cy) || 0, -0.5, 1.5)
      };
      return {type:'line'};
    });
    return {version:1, points, edges};
  }

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function sampleShape(shape, width = 1, height = 1, steps = 10) {
    const s = normalizeShape(shape);
    const result = [];
    for (let i = 0; i < s.points.length; i++) {
      const a = s.points[i];
      const b = s.points[(i + 1) % s.points.length];
      const e = s.edges[i] || {type:'line'};
      result.push({x:a.x * width, y:a.y * height});
      if (e.type === 'curve') {
        const c = {x:e.cx * width, y:e.cy * height};
        for (let tStep = 1; tStep < steps; tStep++) {
          const t = tStep / steps, u = 1 - t;
          result.push({
            x:(u*u*a.x + 2*u*t*c.x + t*t*b.x) * width,
            y:(u*u*a.y + 2*u*t*c.y + t*t*b.y) * height
          });
        }
      }
    }
    return result;
  }

  function convexHull(points) {
    const pts = (points || []).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
      .map(p => ({x:p.x, y:p.y}))
      .sort((a,b) => a.x === b.x ? a.y - b.y : a.x - b.x);
    if (pts.length <= 2) return pts;
    const cross = (o,a,b) => (a.x-o.x)*(b.y-o.y) - (a.y-o.y)*(b.x-o.x);
    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= 0) upper.pop();
      upper.push(p);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  function primitivePoints(primitives, width, height) {
    const points = [];
    for (const s of primitives || []) {
      const x = Number(s.x) || 0, y = Number(s.y) || 0;
      const w = Math.max(1, Number(s.width) || 1), h = Math.max(1, Number(s.height) || 1);
      if (s.type === 'circle') {
        const r = Math.min(w, h) / 2;
        for (let i = 0; i < 32; i++) {
          const a = Math.PI * 2 * i / 32;
          points.push({x:x+w/2+Math.cos(a)*r, y:y+h/2+Math.sin(a)*r});
        }
      } else if (s.type === 'triangle') {
        points.push({x:x+w/2,y}); points.push({x:x+w,y:y+h}); points.push({x,y:y+h});
      } else {
        points.push({x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h});
      }
    }
    const hull = convexHull(points);
    return hull.map(p => ({x:p.x / Math.max(1,width), y:p.y / Math.max(1,height)}));
  }

  function shapeFromPrimitives(primitives, width, height) {
    const points = primitivePoints(primitives, width, height);
    if (points.length < 3) return defaultRect();
    return {version:1, points, edges:points.map(() => ({type:'line'}))};
  }

  function worldPolygon(parent, collider, getGlobalPos) {
    const shape = normalizeShape(collider && collider.customShape);
    const pos = getGlobalPos(parent);
    return sampleShape(shape, parent.width, parent.height).map(p => ({x:pos.x+p.x, y:pos.y+p.y}));
  }

  function bounds(points) {
    if (!Array.isArray(points) || !points.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const point of points) {
      const x = Number(point?.x), y = Number(point?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function sat(a, b, options = {}) {
    const contactTolerance = Math.max(0, Number(options?.contactTolerance) || 0);
    if (!a || !b || a.length < 3 || b.length < 3) return null;
    let smallest = Infinity, best = null;
    const axesFrom = poly => {
      const axes = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i+1)%poly.length];
        const dx = q.x-p.x, dy=q.y-p.y, len=Math.hypot(dx,dy) || 1;
        axes.push({x:-dy/len, y:dx/len});
      }
      return axes;
    };
    const center = poly => poly.reduce((v,p)=>({x:v.x+p.x/poly.length,y:v.y+p.y/poly.length}),{x:0,y:0});
    const ca=center(a), cb=center(b);
    for (const axis of [...axesFrom(a), ...axesFrom(b)]) {
      let minA=Infinity,maxA=-Infinity,minB=Infinity,maxB=-Infinity;
      for (const p of a) { const d=p.x*axis.x+p.y*axis.y; minA=Math.min(minA,d); maxA=Math.max(maxA,d); }
      for (const p of b) { const d=p.x*axis.x+p.y*axis.y; minB=Math.min(minB,d); maxB=Math.max(maxB,d); }
      const overlap=Math.min(maxA,maxB)-Math.max(minA,minB);
      if (overlap <= 0 && (contactTolerance <= 0 || overlap < -contactTolerance)) return null;
      const penetration = Math.max(0, overlap);
      if (penetration < smallest) { smallest=penetration; best={...axis}; }
    }
    if (!best) return null;
    if ((cb.x-ca.x)*best.x+(cb.y-ca.y)*best.y < 0) { best.x *= -1; best.y *= -1; }
    return {depth:smallest, axis:best};
  }

  return {defaultRect, normalizeShape, sampleShape, convexHull, shapeFromPrimitives, worldPolygon, bounds, sat, primitivePoints};
});
