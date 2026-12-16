// The band's drawings. Pure: each function returns an SVG string for Svg.
// Motion is CSS only, so a reduced-motion setting stops all of it.

import { ADVANCE, FONT } from './font'
import type { CacheParts, ForecastParts, PlanState, RatePart, Sky, Tone } from './logic'

export const BG = '#24221c'
export const TEXT = '#e8e2d2'
export const MUTED = '#8d8775'
export const EMPTY = '#4a463b'

export const TONE: Readonly<Record<Tone, string>> = {
  ok: '#6ea8ff',
  watch: '#f5b342',
  high: '#ff8a4c',
  critical: '#ff5f5f',
}

export const MODE_HUE: Readonly<Record<CacheParts['mode'], string>> = {
  warm: '#4eba65',
  cold: '#8fd0e6',
  compacted: '#b9a7e8',
}

const WORD: Readonly<Record<CacheParts['mode'], string>> = { warm: 'WARM', cold: 'COLD', compacted: 'COMPACT' }
const INK = '#17150f'

export type Drawing = { source: string; width: number; height: number }

const widthOf = (text: string, size: number, spacing = 0) =>
  [...text].reduce((sum, ch) => sum + (ADVANCE[ch] ?? 0.6) * size + spacing, 0)

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const STILL = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'
// The band's motion switch off: every drawing holds its first frame.
const FROZEN = 'svg *{animation:none!important}'

const doc = (width: number, height: number, css: string, body: string, hasFont: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>` +
  (hasFont
    ? `@font-face{font-family:CK;font-weight:400 700;src:url(data:font/woff2;base64,${FONT}) format('woff2')}` +
      `text{font-family:CK,'Segoe UI',system-ui,sans-serif}`
    : '') +
  css +
  STILL +
  `</style>${body}</svg>`

type Run = { text: string; size?: number; weight?: number; fill: string; opacity?: number; gap?: number; spacing?: number }

/** Lays text runs out left to right from x; returns the markup and where it ended. */
function runs(list: readonly Run[], start: number, y: number): { svg: string; end: number } {
  let x = start
  let svg = ''

  for (const run of list) {
    const size = run.size ?? 13
    x += run.gap ?? 0
    const opacity = run.opacity === undefined ? '' : ` opacity="${run.opacity}"`
    const spacing = run.spacing ? ` letter-spacing="${run.spacing}"` : ''
    svg += `<text x="${x.toFixed(1)}" y="${y}" font-size="${size}" font-weight="${run.weight ?? 500}" fill="${run.fill}"${opacity}${spacing}>${esc(run.text)}</text>`
    x += widthOf(run.text, size, run.spacing ?? 0)
  }

  return { svg, end: x }
}

// ---------- Usage ----------

const CELL_STEP = 8.5
const USAGE_HEIGHT = 26
const MID = 13
const BASE = 17.5

function usageDots(part: RatePart, cells: number, x: number, index: number): string {
  // The dots fill with the figure shown: up as usage grows, or down as it runs out.
  const lit = (part.percent / 100) * cells
  const color = TONE[part.tone]
  let svg = ''

  for (let i = 0; i < cells; i += 1) {
    const cx = x + 3 + i * CELL_STEP
    const fill = Math.min(1, Math.max(0, lit - i))

    svg += `<circle cx="${cx}" cy="${MID}" r="3" fill="${EMPTY}"/>`

    if (fill > 0) {
      const delay = (i * 0.09 + index * 0.4).toFixed(2)

      svg +=
        `<circle class="dot" cx="${cx}" cy="${MID}" r="3" fill="${color}" filter="url(#glow)"` +
        ` opacity="${Math.max(0.35, fill).toFixed(2)}" style="animation-delay:${delay}s"/>`
    }
  }

  return svg
}

/** USAGE, then each window's dots, percent used or left and reset time, coloured by how much is left. */
export function usageSvg(parts: readonly RatePart[], cells: number, still = false): Drawing {
  let x = 0
  let body = runs([{ text: 'USAGE', size: 12.5, weight: 700, fill: TEXT, spacing: 0.6 }], x, BASE).svg

  x += widthOf('USAGE', 12.5, 0.6) + 14

  parts.forEach((part, index) => {
    const color = TONE[part.tone]
    const label = runs([{ text: part.name, size: 12.5, weight: 700, fill: MUTED }], x, BASE)

    body += label.svg
    x = label.end + 6
    body += usageDots(part, cells, x, index)
    x += cells * CELL_STEP + 5

    const className = part.tone === 'critical' ? ' class="alert"' : ''
    const words = runs(
      [
        { text: `${part.percent}%`, size: 14, weight: 700, fill: color },
        { text: part.word, size: 12.5, weight: 500, fill: color, opacity: 0.8, gap: 3.5 },
        ...(part.isLow ? [{ text: 'LOW', size: 11.5, weight: 700, fill: color, gap: 5, spacing: 0.5 }] : []),
        ...(part.reset ? [{ text: `· ${part.reset}`, size: 12.5, weight: 500, fill: color, opacity: 0.62, gap: 5 }] : []),
      ],
      x,
      BASE,
    )

    body += `<g${className}>${words.svg}</g>`
    x = words.end + 18
  })

  const width = Math.ceil(x - 12)
  const css =
    '.dot{animation:breathe 3.2s ease-in-out infinite}@keyframes breathe{0%,70%,100%{filter:none}35%{filter:brightness(1.35)}}' +
    '.alert{animation:alert 1.3s ease-in-out infinite}@keyframes alert{50%{opacity:.5}}' +
    (still ? FROZEN : '')
  const defs = '<defs><filter id="glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="1.1" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'

  return { source: doc(width, USAGE_HEIGHT, css, defs + body, true), width, height: USAGE_HEIGHT }
}

// ---------- Cache status ----------

/** The compaction state's colour; each state also has its own shape, so colour is never the only cue. */
export const PLAN_HUE: Readonly<Record<PlanState, string>> = { timer: '#f5b342', on: '#4eba65', off: MUTED }

/** A terminal's stand-in for the icon: a clock face, a filled dot, an empty one. */
export const PLAN_GLYPH: Readonly<Record<PlanState, string>> = { timer: '◷', on: '●', off: '○' }

const PLAN_ICON = 12

/** The compaction icon, 12px square from x, centred on cy: a clock, a ticked disc, or a struck-out ring. */
function planIcon(state: PlanState, x: number, cy: number): string {
  const cx = x + PLAN_ICON / 2
  const hue = PLAN_HUE[state]

  if (state === 'timer') {
    return (
      `<circle cx="${cx}" cy="${cy}" r="5" fill="none" stroke="${hue}" stroke-width="1.6"/>` +
      `<path d="M${cx} ${cy}V${cy - 3.2}" stroke="${hue}" stroke-width="1.5" stroke-linecap="round"/>` +
      `<path class="hand" d="M${cx} ${cy}H${cx + 2.6}" stroke="${hue}" stroke-width="1.5" stroke-linecap="round" style="transform-origin:${cx}px ${cy}px"/>`
    )
  }

  if (state === 'on') {
    return (
      `<circle cx="${cx}" cy="${cy}" r="5.6" fill="${hue}"/>` +
      `<path d="M${cx - 2.6} ${cy + 0.1}l1.8 1.8 3.4-3.6" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
    )
  }

  return (
    `<circle cx="${cx}" cy="${cy}" r="5" fill="none" stroke="${hue}" stroke-width="1.5"/>` +
    `<path d="M${cx - 3.5} ${cy + 3.5}L${cx + 3.5} ${cy - 3.5}" stroke="${hue}" stroke-width="1.5" stroke-linecap="round"/>`
  )
}

/** The chip, with a light sweeping across it, then the time, cost and plan. */
export function statusSvg(cache: CacheParts, still = false, awake?: { text: string; isOn: boolean }): Drawing {
  const hue = MODE_HUE[cache.mode]
  const word = WORD[cache.mode]
  const chipWidth = Math.ceil(widthOf(word, 12, 1) + 18)
  const chipHeight = 20
  // Room around the chip, so its glow fades out inside the drawing.
  const left = 7
  const top = 7
  const y = 21.5
  const lead = runs(
    [
      { text: cache.time, size: 13.5, weight: 700, fill: hue },
      ...(cache.cost ? [{ text: `· ${cache.cost}`, size: 13.5, weight: 700, fill: TEXT, gap: 5 }] : []),
    ],
    left + chipWidth + 8,
    y,
  )
  let plan = ''
  let end = lead.end

  if (cache.plan) {
    const state = cache.planState ?? 'on'
    const dot = runs([{ text: '·', size: 12.5, weight: 500, fill: MUTED, gap: 5 }], end, y)
    const iconX = dot.end + 5
    const words = runs([{ text: cache.plan, size: 12.5, weight: 600, fill: state === 'off' ? MUTED : TEXT, opacity: state === 'off' ? 1 : 0.88 }], iconX + PLAN_ICON + 4, y)

    plan = dot.svg + `<g role="img" aria-label="${state}">${planIcon(state, iconX, y - 4.4)}</g>` + words.svg
    end = words.end
  }

  if (awake) {
    // The same icons as idle compaction: a green tick on, a grey struck-out ring off.
    const state: PlanState = awake.isOn ? 'on' : 'off'
    const dot = runs([{ text: '·', size: 12.5, weight: 500, fill: MUTED, gap: 5 }], end, y)
    const iconX = dot.end + 5
    const words = runs([{ text: awake.text, size: 12.5, weight: 600, fill: awake.isOn ? TEXT : MUTED, opacity: awake.isOn ? 0.88 : 1 }], iconX + PLAN_ICON + 4, y)

    plan += dot.svg + `<g role="img" aria-label="${state}">${planIcon(state, iconX, y - 4.4)}</g>` + words.svg
    end = words.end
  }

  const text = { svg: lead.svg + plan, end }
  const width = Math.ceil(text.end + 2)
  const height = 34
  const css =
    '.chip{animation:halo 2.8s ease-in-out infinite}@keyframes halo{50%{filter:drop-shadow(0 0 3.5px ' + hue + ')}}' +
    '.sweep{animation:sweep 4.5s ease-in-out infinite}@keyframes sweep{0%,55%{transform:translateX(-30px)}100%{transform:translateX(' + (chipWidth + 30) + 'px)}}' +
    '.hand{animation:hand 6s linear infinite}@keyframes hand{to{transform:rotate(360deg)}}' +
    (still ? FROZEN : '')
  const body =
    `<defs><clipPath id="c"><rect x="${left}" y="${top}" width="${chipWidth}" height="${chipHeight}" rx="6.5"/></clipPath></defs>` +
    `<g class="chip"><rect x="${left}" y="${top}" width="${chipWidth}" height="${chipHeight}" rx="6.5" fill="${hue}"/></g>` +
    `<g clip-path="url(#c)"><path class="sweep" d="M${left} ${top + chipHeight}L${left + 10} ${top}h9L${left + 9} ${top + chipHeight}z" fill="#fff" opacity=".4"/></g>` +
    `<text x="${left + chipWidth / 2}" y="${top + 14.2}" font-size="12" font-weight="700" letter-spacing="1" text-anchor="middle" fill="${INK}">${word}</text>` +
    text.svg

  return { source: doc(width, height, css, body, true), width, height }
}

// ---------- The mascot ----------

type Palette = Readonly<Record<string, string>>

const WARM: Palette = { H: '#f0a285', B: '#d97757', S: '#b95d3f', D: '#8c452e', E: '#22140e', W: '#ffffff', C: '#ee9c84' }
const ICE: Palette = { H: '#f0fafd', B: '#b7deeb', S: '#8cbfd2', D: '#5f93a8', E: '#2c4653', W: '#ffffff', C: '#d6edf5' }

// One letter a pixel on a 20 by 12 grid: highlight, base, shade, deep shade.
const BODY = [
  '....HHHHHHHHHHHH....',
  '...HHBBBBBBBBBBBS...',
  '...HHBBBBBBBBBBBS...',
  '...HBBBBBBBBBBBBS...',
  '...HBBBBBBBBBBBSS...',
  '...HBBBBBBBBBBBSS...',
  '...HBCCBBBBBBCCBS...',
  '...HBBBBBDDBBBBSS...',
  '...BBBBBBBBBBBSSS...',
  '....SSSSSSSSSSSS....',
]
const EYES = [
  '....................',
  '....................',
  '.....EEE....EEE.....',
  '.....EWE....EWE.....',
  '.....EEE....EEE.....',
  '.....EEE....EEE.....',
]
const SHUT = [
  '....................',
  '....................',
  '....................',
  '....................',
  '.....EEE....EEE.....',
]
const ARM_LEFT = ['....', '....', '....', '....', 'HHH.', 'BBB.', 'SSS.']
const ARM_RIGHT = ['....', '....', '....', '....', '.BBS', '.BBS', '.SSD']
const LEG = ['HS', 'BS', 'SD']

/** One path per colour: separate rects at fractional sizes leave seams. */
function pixels(rows: readonly string[], palette: Palette, ox: number, oy: number): string {
  const paths = new Map<string, string>()

  rows.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      if (palette[ch]) paths.set(ch, `${paths.get(ch) ?? ''}M${ox + x} ${oy + y}h1v1h-1z`)
    })
  })

  return [...paths].map(([ch, d]) => `<path d="${d}" fill="${palette[ch]}"/>`).join('')
}

function figure(palette: Palette, isAsleep: boolean): string {
  const legs = [4, 7, 11, 14]
    .map((x, i) => `<g class="leg l${i}">${pixels(LEG, palette, x + 2, 11)}</g>`)
    .join('')
  const eyes = isAsleep
    ? pixels(SHUT, palette, 2, 2)
    : `<g class="eyes">${pixels(EYES, palette, 2, 2)}</g>` +
      `<g class="lids">${pixels(['EEE....EEE'], palette, 7, 6)}</g>`

  return (
    legs +
    `<g class="arm al">${pixels(ARM_LEFT, palette, 2, 1)}</g>` +
    `<g class="arm ar">${pixels(ARM_RIGHT, palette, 18, 1)}</g>` +
    pixels(BODY, palette, 2, 2) +
    eyes
  )
}

const FIGURE_CSS =
  '.fig,.arm,.leg,.eyes,.lids{transform-box:fill-box;transform-origin:center}' +
  '.lids{opacity:0;animation:blink 4.2s steps(1) infinite}@keyframes blink{0%,91%,100%{opacity:0}92%,96%{opacity:1}}' +
  '.eyes{animation:look 7s steps(1) infinite}@keyframes look{0%,62%,100%{transform:none}63%,74%{transform:translateX(.6px)}}'

const WARM_CSS =
  '.fig{animation:bob 2.2s ease-in-out infinite}@keyframes bob{50%{transform:translateY(-1.2px)}}' +
  '.shadow{transform-box:fill-box;transform-origin:center;animation:shadow 2.2s ease-in-out infinite}@keyframes shadow{50%{transform:scaleX(.82)}}' +
  '.ember{opacity:0;animation:ember 2.6s ease-out infinite}@keyframes ember{0%{opacity:0;transform:none}25%{opacity:.95}100%{opacity:0;transform:translateY(-7px)}}' +
  '.e2{animation-delay:.9s}.e3{animation-delay:1.7s}' +
  'svg:hover .fig{animation:hop .55s ease-in-out infinite}@keyframes hop{50%{transform:translateY(-3px)}}' +
  'svg:hover .al{animation:wave .28s ease-in-out infinite}@keyframes wave{50%{transform:translateY(-3px)}}' +
  'svg:hover .ar{animation:wave .28s ease-in-out .14s infinite}'

const COLD_CSS =
  '.fig{animation:shiver 3.4s linear infinite}@keyframes shiver{0%,84%,100%{transform:none}86%,90%,94%{transform:translateX(-.35px)}88%,92%,96%{transform:translateX(.35px)}}' +
  '.lids{animation:none}' +
  '.flake{opacity:0;animation:fall 3.4s linear infinite}@keyframes fall{0%{opacity:0;transform:none}15%{opacity:1}85%{opacity:.9}100%{opacity:0;transform:translate(1px,15px)}}' +
  '.f2{animation-delay:1.1s}.f3{animation-delay:2.3s}' +
  '.twinkle{transform-box:fill-box;transform-origin:center;animation:twinkle 2.9s ease-in-out infinite}@keyframes twinkle{0%,55%,100%{opacity:0;transform:scale(.4)}72%{opacity:1;transform:scale(1)}}' +
  'svg:hover .fig{animation:shake .16s linear infinite}@keyframes shake{25%{transform:translateX(-.5px)}75%{transform:translateX(.5px)}}' +
  'svg:hover .twinkle{animation-duration:.9s}'

const SLEEP_CSS =
  '.fig{animation:breath 3.6s ease-in-out infinite}@keyframes breath{50%{transform:scaleY(.965)}}' +
  '.z{opacity:0;font-weight:700;animation:zed 3.6s ease-out infinite}@keyframes zed{0%{opacity:0;transform:none}25%{opacity:.95}100%{opacity:0;transform:translate(4px,-7px)}}' +
  '.z2{animation-delay:1.2s}.z3{animation-delay:2.4s}'

const SIZE = { width: 46, height: 36 }

/** The mascot: bobbing with embers when warm, iced over when cold, napping once compacted. */
export function mascotSvg(mode: CacheParts['mode'], still = false): Drawing {
  const shadow = '<ellipse class="shadow" cx="12" cy="16.6" rx="8.5" ry=".8" fill="#000" opacity=".4"/>'
  const open = '<g transform="translate(1 2.5)" shape-rendering="crispEdges">'
  let css = FIGURE_CSS
  let body = ''

  if (mode === 'warm') {
    css += WARM_CSS
    body =
      `${shadow}${open}<g class="fig">${figure(WARM, false)}</g></g>` +
      '<circle class="ember" cx="4" cy="8" r=".55" fill="#ffc27a"/>' +
      '<circle class="ember e2" cx="20.5" cy="6" r=".45" fill="#ff9d5c"/>' +
      '<circle class="ember e3" cx="13" cy="3.5" r=".4" fill="#ffd9a0"/>'
  } else if (mode === 'cold') {
    css += COLD_CSS
    body =
      `${shadow}${open}<g class="fig">${figure(ICE, false)}</g></g>` +
      '<rect x=".9" y="1" width="23" height="15.2" rx="2.4" fill="#8fd0e6" fill-opacity=".26" stroke="#d4eff8" stroke-width=".5"/>' +
      '<path d="M3 5.4l3-3M3 8l1.5-1.5M20 14.4l2.2-2.2" stroke="#fff" stroke-opacity=".8" stroke-width=".45" stroke-linecap="round"/>' +
      '<path d="M5 16.2h1.8l-.9 1.9zM11.5 16.2h1.6l-.8 1.4zM18 16.2h1.8l-.9 2z" fill="#d4eff8"/>' +
      '<path class="twinkle" d="M23.6 .1l.4 1.3 1.3.4-1.3.4-.4 1.3-.4-1.3-1.3-.4 1.3-.4z" fill="#fff"/>' +
      '<circle class="flake" cx="2.6" cy="1.2" r=".35" fill="#fff"/>' +
      '<circle class="flake f2" cx="12" cy=".8" r=".3" fill="#fff"/>' +
      '<circle class="flake f3" cx="21" cy="1" r=".35" fill="#fff"/>'
  } else {
    css += SLEEP_CSS
    body =
      `${shadow}${open}<g class="fig">${figure(WARM, true)}</g></g>` +
      '<g font-family="system-ui,sans-serif" fill="#b9a7e8">' +
      '<text class="z" x="20" y="6" font-size="3">z</text>' +
      '<text class="z z2" x="21" y="5" font-size="3.6">z</text>' +
      '<text class="z z3" x="22" y="4" font-size="4.2">Z</text></g>'
  }

  if (still) css += FROZEN

  const source = doc(SIZE.width, SIZE.height, css, `<g transform="scale(1.72 1.72) translate(.2 .2)">${body}</g>`, false)

  return { source, width: SIZE.width, height: SIZE.height }
}

// ---------- Context forecast ----------

const SKY_PALETTE: Palette = {
  Y: '#f5c451', // sun
  O: '#e0953a', // sun shade
  L: '#e8e2d2', // cloud
  G: '#b4ad9c', // cloud shade
  D: '#8d8775', // rain cloud
  K: '#5f5a4d', // storm cloud shade
  B: '#6ea8ff', // drop
  Z: '#ffe066', // bolt
}

// 16 by 14 pixels, one letter a pixel, as the mascot is drawn.
const SUN = ['......YYYY......', '.....YYYYYY.....', '....YYYYYYYO....', '....YYYYYYYO....', '....YYYYYYYO....', '.....YYYYYO.....', '......OOOO......']
const RAYS = ['.......Y........', '..Y.........Y...', '................', 'YY............YY', '................', '..Y.........Y...', '.......Y........']
const CLOUD = ['......LLL.......', '....LLLLLLL.....', '..LLLLLLLLLLL...', '.LLLLLLLLLLLLL..', '.LLLLLLLLLLLLLL.', '..GGGGGGGGGGGG..']
const DARK = ['......DDD.......', '....DDDDDDD.....', '..DDDDDDDDDDD...', '.DDDDDDDDDDDDD..', '.DDDDDDDDDDDDDD.', '..KKKKKKKKKKKK..']
const BOLT = ['..ZZ', '.ZZ.', 'ZZZZ', '..Z.', '.Z..']
const drop = (x: number, y: number, n: number) => `<g class="drop d${n}">${pixels(['B', 'B'], SKY_PALETTE, x, y)}</g>`

/** The sky as a small pixel picture: sun, sun behind cloud, rain, thunder, then a squall that pulses. */
function skyIcon(sky: Sky): string {
  if (sky === 'fair') return `<g class="rays">${pixels(RAYS, SKY_PALETTE, 0, 3)}</g>${pixels(SUN, SKY_PALETTE, 0, 3)}`

  if (sky === 'overcast') return `<g class="rays">${pixels(RAYS.slice(0, 4), SKY_PALETTE, 0, 0)}</g>${pixels(SUN.slice(0, 5), SKY_PALETTE, 0, 0)}<g class="drift">${pixels(CLOUD, SKY_PALETTE, 0, 6)}</g>`

  const cloud = sky === 'rain' ? CLOUD : DARK
  const drops = sky === 'rain' ? [drop(4, 8, 1), drop(8, 9, 2), drop(12, 8, 3)] : [drop(3, 8, 1), drop(13, 9, 3), ...(sky === 'squall' ? [drop(6, 9, 2), drop(10, 8, 1)] : [])]
  const bolt = sky === 'rain' ? '' : `<g class="bolt">${pixels(BOLT, SKY_PALETTE, 7, 8)}</g>`

  return `<g class="${sky === 'squall' ? 'blow' : ''}">${drops.join('')}${bolt}<g class="drift">${pixels(cloud, SKY_PALETTE, 0, 2)}</g></g>`
}

const SKY_CSS =
  '.rays{animation:rays 3.6s ease-in-out infinite}@keyframes rays{50%{opacity:.35}}' +
  '.drift{animation:drift 6s ease-in-out infinite}@keyframes drift{50%{transform:translateX(.6px)}}' +
  '.drop{opacity:0;animation:fall 1.1s linear infinite}@keyframes fall{0%{opacity:0;transform:none}20%{opacity:1}100%{opacity:0;transform:translateY(5px)}}' +
  '.d2{animation-delay:.37s}.d3{animation-delay:.74s}' +
  '.bolt{opacity:.15;animation:flash 3.2s steps(1) infinite}@keyframes flash{0%,78%,100%{opacity:.15}80%,84%,90%{opacity:1}82%,88%{opacity:.4}}' +
  '.blow{transform:skewX(-8deg);transform-origin:center bottom;transform-box:fill-box}' +
  '.alert{animation:alert 1.3s ease-in-out infinite}@keyframes alert{50%{opacity:.5}}'

const FORECAST_HEIGHT = 26
const BAR_WIDTH = 4
const BAR_STEP = 6
const BAR_TALL = 14

/** CONTEXT, the sky, its word, the percent of the limit and the size, a bar a turn, and the last change. */
export function forecastSvg(parts: ForecastParts, still = false, slots = 12): Drawing {
  let x = 0
  let body = runs([{ text: 'CONTEXT', size: 12.5, weight: 700, fill: TEXT, spacing: 0.6 }], x, BASE).svg
  const color = TONE[parts.tone]

  x += widthOf('CONTEXT', 12.5, 0.6) + 10
  body += `<g role="img" aria-label="${parts.sky}" transform="translate(${x.toFixed(1)} 2) scale(1.4)" shape-rendering="crispEdges">${skyIcon(parts.sky)}</g>`
  x += 16 * 1.4 + 6

  const words = runs(
    [
      { text: parts.word, size: 12.5, weight: 700, fill: color },
      { text: `${parts.percent}%`, size: 14, weight: 700, fill: color, gap: 6 },
      { text: `of ${parts.of}`, size: 12.5, weight: 500, fill: color, opacity: 0.8, gap: 3.5 },
      { text: `· ${parts.size}`, size: 12.5, weight: 500, fill: MUTED, gap: 5 },
    ],
    x,
    BASE,
  )

  body += `<g${parts.tone === 'critical' ? ' class="alert"' : ''}>${words.svg}</g>`
  x = words.end + 10

  // Bars fill against the same limit as the percent, so a bar at the top means the limit.
  const shown = parts.bars.slice(-slots)
  const base = 20.5

  for (let i = 0; i < slots; i += 1) {
    const bx = x + i * BAR_STEP
    const at = i - (slots - shown.length)

    body += `<rect x="${bx}" y="${base - BAR_TALL}" width="${BAR_WIDTH}" height="${BAR_TALL}" rx="1" fill="${EMPTY}" opacity=".55"/>`

    if (at >= 0) {
      const tall = Math.max(1.5, (shown[at] ?? 0) * BAR_TALL)
      const tone = parts.barTones[parts.barTones.length - shown.length + at] ?? parts.tone

      body += `<rect x="${bx}" y="${(base - tall).toFixed(1)}" width="${BAR_WIDTH}" height="${tall.toFixed(1)}" rx="1" fill="${TONE[tone]}"/>`
    }
  }

  x += slots * BAR_STEP - (BAR_STEP - BAR_WIDTH)

  if (parts.delta) {
    const delta = runs([{ text: parts.delta, size: 12.5, weight: 600, fill: TEXT, opacity: 0.8, gap: 7 }], x, BASE)

    body += delta.svg
    x = delta.end
  }

  const width = Math.ceil(x + 2)

  return { source: doc(width, FORECAST_HEIGHT, SKY_CSS + (still ? FROZEN : ''), body, true), width, height: FORECAST_HEIGHT }
}
