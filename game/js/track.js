// The Sunset Circuit: a closed loop centreline, its geometry queries and its paint.
// The track is a Catmull-Rom spline through hand placed control points, sampled into
// a dense polyline. Every car reads the same queries: nearest sample, distance off
// the centreline, and progress along the loop, which is how laps are counted.

export const TRACK_WIDTH = 96;
export const HALF_WIDTH = TRACK_WIDTH / 2;

// Control points of the circuit, clockwise from the start straight at the bottom.
const CONTROL_POINTS = [
  [560, 642], [830, 642], [1020, 612], [1132, 522], [1152, 402],
  [1082, 292], [1142, 172], [1002, 108], [822, 132], [702, 80],
  [542, 112], [422, 70], [262, 110], [152, 202], [122, 332],
  [192, 432], [132, 532], [222, 622], [382, 652],
];

const SAMPLES_PER_SEGMENT = 26;

// Boost pads sit on straights, named by their fraction around the loop.
export const BOOST_PADS = [
  { at: 0.10, length: 0.035 },
  { at: 0.36, length: 0.035 },
  { at: 0.63, length: 0.035 },
  { at: 0.86, length: 0.035 },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function buildSamples() {
  const pts = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      pts.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  return pts;
}

export class Track {
  constructor() {
    this.points = buildSamples();
    this.count = this.points.length;
    // Cumulative distance along the loop, in pixels, and the loop total.
    this.cumulative = new Array(this.count + 1);
    this.cumulative[0] = 0;
    for (let i = 0; i < this.count; i += 1) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      this.cumulative[i + 1] = this.cumulative[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.length = this.cumulative[this.count];
    // Boost pads as sample index ranges, so a car only needs its sample index.
    this.pads = BOOST_PADS.map((pad) => {
      const centre = Math.floor(pad.at * this.count);
      const half = Math.max(2, Math.floor((pad.length * this.count) / 2));
      return { start: centre - half, end: centre + half };
    });
    this.startIndex = 0;
  }

  /** Point on the centreline at a distance (pixels) around the loop. Wraps. */
  pointAt(distance) {
    let d = distance % this.length;
    if (d < 0) d += this.length;
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cumulative[mid + 1] < d) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.min(lo, this.count - 1);
    const segStart = this.cumulative[i];
    const segLen = this.cumulative[i + 1] - segStart || 1;
    const t = (d - segStart) / segLen;
    const a = this.points[i];
    const b = this.points[(i + 1) % this.count];
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, index: i };
  }

  /** Heading of the centreline at a distance around the loop, in radians. */
  headingAt(distance) {
    const a = this.pointAt(distance - 4);
    const b = this.pointAt(distance + 4);
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  /** Index of the sample nearest (x, y). Brute force: a few hundred samples, cheap. */
  nearestIndex(x, y) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.count; i += 1) {
      const dx = this.points[i][0] - x;
      const dy = this.points[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  /** Distance around the loop of a sample index, in pixels. */
  distanceOfIndex(index) {
    return this.cumulative[((index % this.count) + this.count) % this.count];
  }

  /** Signed distance from (x, y) to the centreline: positive is left of travel. */
  lateralOffset(x, y, index) {
    const p = this.points[index];
    const q = this.points[(index + 1) % this.count];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len = Math.hypot(dx, dy) || 1;
    return ((x - p[0]) * -dy + (y - p[1]) * dx) / len;
  }

  /** True when the sample index sits on any boost pad. */
  isBoostIndex(index) {
    for (const pad of this.pads) {
      const wrapped = ((index % this.count) + this.count) % this.count;
      const start = ((pad.start % this.count) + this.count) % this.count;
      const end = ((pad.end % this.count) + this.count) % this.count;
      if (start <= end ? (wrapped >= start && wrapped <= end) : (wrapped >= start || wrapped <= end)) return true;
    }
    return false;
  }

  /** Draw the whole circuit: grass, asphalt, edges, centre dashes, boost pads, start line. */
  draw(ctx, time) {
    this.drawGrass(ctx, time);
    this.drawAsphalt(ctx);
    this.drawBoostPads(ctx, time);
    this.drawCentreLine(ctx);
    this.drawStartLine(ctx);
  }

  drawGrass(ctx, time) {
    const g = ctx.createLinearGradient(0, 0, 0, 720);
    g.addColorStop(0, '#3f7d3a');
    g.addColorStop(0.5, '#2e6b34');
    g.addColorStop(1, '#27592e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1280, 720);
    // Mown stripes across the infield, subtle so the road stays the star.
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i += 1) {
      if (i % 2 === 0) ctx.fillRect(0, i * 80, 1280, 40);
    }
    ctx.restore();
    this.drawTrees(ctx, time);
  }

  drawTrees(ctx, time) {
    // Procedural trees and rocks placed clear of the road, fixed by a tiny hash.
    const spots = [
      [80, 90], [640, 260], [880, 300], [420, 300], [980, 470], [640, 480],
      [330, 480], [760, 560], [90, 430], [1080, 640], [520, 40], [60, 640],
      [1150, 250], [300, 210], [700, 380], [420, 560], [980, 90], [210, 90],
    ];
    for (const [x, y] of spots) {
      const sway = Math.sin(time * 0.001 + x * 0.05) * 1.5;
      ctx.fillStyle = '#1d4d22';
      ctx.beginPath();
      ctx.arc(x + sway, y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2f7a33';
      ctx.beginPath();
      ctx.arc(x + sway - 4, y - 4, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#8d8d7a';
    for (const [x, y] of [[500, 220], [900, 560], [180, 480], [1050, 330]]) {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawAsphalt(ctx) {
    // Outer edge (verge) then the road itself, both stroked along the polyline.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#e8e4d8';
    ctx.lineWidth = TRACK_WIDTH + 14;
    this.strokePath(ctx);
    ctx.strokeStyle = '#3a3a42';
    ctx.lineWidth = TRACK_WIDTH;
    this.strokePath(ctx);
    // Inner asphalt shading: a darker centre ribbon.
    ctx.strokeStyle = '#34343c';
    ctx.lineWidth = TRACK_WIDTH - 22;
    this.strokePath(ctx);
  }

  strokePath(ctx) {
    ctx.beginPath();
    ctx.moveTo(this.points[0][0], this.points[0][1]);
    for (let i = 1; i < this.count; i += 1) ctx.lineTo(this.points[i][0], this.points[i][1]);
    ctx.closePath();
    ctx.stroke();
  }

  drawCentreLine(ctx) {
    ctx.save();
    ctx.strokeStyle = '#f5d76e';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 30]);
    ctx.beginPath();
    ctx.moveTo(this.points[0][0], this.points[0][1]);
    for (let i = 1; i < this.count; i += 1) ctx.lineTo(this.points[i][0], this.points[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  drawBoostPads(ctx, time) {
    const pulse = 0.75 + 0.25 * Math.sin(time * 0.006);
    for (const pad of this.pads) {
      const centreDist = this.distanceOfIndex(pad.start + Math.floor((pad.end - pad.start) / 2));
      const heading = this.headingAt(centreDist);
      const centre = this.pointAt(centreDist);
      const padLen = 46;
      ctx.save();
      ctx.translate(centre.x, centre.y);
      ctx.rotate(heading);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#ff7a1a';
      ctx.fillRect(-padLen / 2, -HALF_WIDTH + 6, padLen, TRACK_WIDTH - 12);
      ctx.fillStyle = '#ffd23e';
      for (let k = -1; k <= 1; k += 1) {
        ctx.beginPath();
        ctx.moveTo(k * 14 - 8, -HALF_WIDTH + 14);
        ctx.lineTo(k * 14 + 8, -HALF_WIDTH + 14);
        ctx.lineTo(k * 14 - 2, HALF_WIDTH - 14);
        ctx.lineTo(k * 14 - 18, HALF_WIDTH - 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawStartLine(ctx) {
    const start = this.pointAt(0);
    const heading = this.headingAt(0);
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(heading);
    const square = 12;
    for (let row = -3; row < 3; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        const dark = (row + col) % 2 === 0;
        ctx.fillStyle = dark ? '#111111' : '#f8f8f8';
        ctx.fillRect(col * square - square, row * square, square, square);
      }
    }
    ctx.restore();
    // Start gantry: two posts and a banner naming the circuit.
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(heading);
    ctx.fillStyle = '#22222a';
    ctx.fillRect(-4, -HALF_WIDTH - 26, 8, 22);
    ctx.fillRect(-4, HALF_WIDTH + 4, 8, 22);
    ctx.fillStyle = '#ff5a3c';
    ctx.fillRect(-34, -HALF_WIDTH - 30, 68, 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, -HALF_WIDTH - 22);
    ctx.restore();
  }
}
