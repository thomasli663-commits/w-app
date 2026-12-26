// The charts are drawn as SVG, in the width they are shown at.

import { daysBetween, plusDays } from "./dates.js";
import { formatKcal } from "./format.js";
import { formatAmount } from "./nutrition.js";
import { html, useEffect, useRef, useState } from "./ui.js";

function* steps() {
  for (let size = 0.5; ; size *= 10) yield* [size, size * 2, size * 4];
}

/** Round numbers for an axis: they enclose low and high, with at most this many steps between them. */
export function axisTicks(low, high, most = 4) {
  for (const step of steps()) {
    const first = Math.floor(low / step);
    if (Math.ceil(high / step) - first > most) continue;
    const last = Math.max(Math.ceil(high / step), first + 1);
    return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
  }
}

/** Draws with the real width, so that text and lines keep their size on every phone. */
function Chart({ height, description, draw }) {
  const frame = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  return html`
    <div class="chart" ref=${frame} style=${{ height: `${height}px` }}>
      ${width > 0 && html`<svg width=${width} height=${height} role="img" aria-label=${description}>${draw(width)}</svg>`}
    </div>
  `;
}

const BAR_HEIGHT = 150;

/** One bar per day, with its value on top. The dashed line is the goal. */
export function DayBars({ bars, goal }) {
  const highest = Math.max(...bars.map((bar) => bar.value), goal ?? 0, 1);
  return html`
    <div class="day-bars">
      ${goal != null && html`<div class="goal-line-mark" style=${{ bottom: `${26 + (BAR_HEIGHT * goal) / highest}px` }}></div>`}
      ${bars.map(
        (bar) => html`
          <button class="day-bar ${bar.isHighlighted ? "" : "is-today"}" aria-label=${bar.description} onClick=${bar.onClick}>
            <span class="bar-value">${bar.value === 0 ? "–" : formatKcal(bar.value)}</span>
            <span class="bar" style=${{ height: `${(BAR_HEIGHT * bar.value) / highest}px` }}></span>
            <span class="bar-label">${bar.label}</span>
          </button>
        `,
      )}
    </div>
  `;
}

const MOST_DOTS = 35;
const path = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");

/** The weights as a line, next to the dashed line of the plan. Both are lists of [date, kg]. */
export function WeightChart({ weights, expected, first, last, dateLabel, description }) {
  const height = 230;
  const all = [...weights, ...expected].map(([, kg]) => kg);
  const ticks = axisTicks(Math.min(...all), Math.max(...all));
  const days = Math.max(daysBetween(first, last), 1);
  const draw = (width) => {
    const [left, right, top, bottom] = [40, width - 8, 10, height - 26];
    const x = (date) => left + ((right - left) * daysBetween(first, date)) / days;
    const y = (kg) => bottom - ((bottom - top) * (kg - ticks[0])) / (ticks.at(-1) - ticks[0]);
    const place = ([date, kg]) => [x(date), y(kg)];
    const points = weights.map(place);
    const middle = plusDays(first, Math.floor(days / 2));
    return html`
      ${ticks.map(
        (tick) => html`
          <line class="grid" x1=${left} x2=${right} y1=${y(tick)} y2=${y(tick)} />
          <text x=${left - 8} y=${y(tick) + 4.5} text-anchor="end">${formatAmount(tick)}</text>
        `,
      )}
      <text x=${left} y=${bottom + 19}>${dateLabel(first)}</text>
      <text x=${x(middle)} y=${bottom + 19} text-anchor="middle">${dateLabel(middle)}</text>
      <text x=${right} y=${bottom + 19} text-anchor="end">${dateLabel(last)}</text>
      <path class="plan-line" d=${path(expected.map(place))} />
      <path class="weight-line" d=${path(points)} />
      ${(points.length <= MOST_DOTS ? points : points.slice(-1)).map(([cx, cy]) => html`<circle class="dot" cx=${cx} cy=${cy} r="5" />`)}
    `;
  };
  return html`<${Chart} height=${height} description=${description} draw=${draw} />`;
}

const ROW = 52;

/** Estimates below each other on one scale, each with the range it is probably in: { label, value, error, isMain }. */
export function ErrorBars({ bars, zeroLabel, description }) {
  const height = 34 + ROW * bars.length;
  const ticks = axisTicks(
    Math.min(0, ...bars.map(({ value, error }) => value - error)),
    Math.max(0, ...bars.map(({ value, error }) => value + error)),
  );
  const draw = (width) => {
    const bottom = height - 26;
    const x = (kcal) => 20 + ((width - 40) * (kcal - ticks[0])) / (ticks.at(-1) - ticks[0]);
    return html`
      ${ticks.map(
        (tick) => html`
          <line class=${tick === 0 ? "zero" : "grid"} x1=${x(tick)} x2=${x(tick)} y1="0" y2=${bottom} />
          <text x=${x(tick)} y=${bottom + 19} text-anchor="middle">
            ${tick === 0 ? zeroLabel : (tick < 0 ? "−" : "+") + formatKcal(Math.abs(tick))}
          </text>
        `,
      )}
      ${bars.map(({ label, value, error, isMain }, i) => {
        const y = ROW * i + 36;
        // The name stays inside, also when the value is at the edge.
        const half = label.length * 3.9 + 4;
        const name = Math.min(Math.max(x(value), half), width - half);
        const [from, to] = [x(value - error), x(value + error)];
        return html`
          <g class=${isMain ? "gold-text" : "quiet-text"}>
            <text class="bar-name" x=${name} y=${ROW * i + 17} text-anchor="middle">${label}</text>
            ${error > 0 && html`<path class="error" d=${`M${from},${y}H${to}M${from},${y - 7}v14M${to},${y - 7}v14`} />`}
            <circle class="estimate" cx=${x(value)} cy=${y} r="7" />
          </g>
        `;
      })}
    `;
  };
  return html`<${Chart} height=${height} description=${description} draw=${draw} />`;
}

export const Legend = ({ kind, children }) => html`
  <span class="legend small quiet-text">
    <svg width="22" height="12" aria-hidden="true"><path class=${`${kind}-line`} d="M0,6H22" /></svg>${children}
  </span>
`;
