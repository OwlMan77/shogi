/** Drives the loading screen that index.html paints before any script runs. */
const screen = document.getElementById('loading')
const bar = screen?.querySelector<HTMLElement>('.loading-bar')
const fill = bar?.querySelector<HTMLElement>('span')
const text = document.getElementById('loading-text')

const say = (message: string) => { if (text && text.textContent !== message) text.textContent = message }

/** Show measured progress, 0 to 1. */
export function loadingProgress(fraction: number, message: string) {
  const percent = Math.round(Math.max(0, Math.min(1, fraction)) * 100)
  bar?.classList.remove('wait')
  bar?.setAttribute('aria-valuenow', String(percent))
  if (fill) fill.style.width = `${percent}%`
  say(message)
}

/** Fade the screen out and take it off the page. */
export function loadingDone() {
  if (!screen) return
  screen.classList.add('done')
  // Matches the opacity transition on #loading in index.html, with a little slack.
  window.setTimeout(() => screen.remove(), 1100)
}

export function loadingFailed(message: string) {
  screen?.classList.add('failed')
  say(message)
}
