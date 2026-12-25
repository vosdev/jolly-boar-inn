/**
 * Where the bar, the footer and Home point. None of it is configurable: the AGPL wants a
 * way to the source from the running service, and a fork's links should still lead
 * upstream. So does the ask for a bond: whoever hosts it, the same person made it.
 */

export const REPO_URL = 'https://github.com/vosdev/jolly-boar-inn'
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`
export const RELEASES_URL = `${REPO_URL}/releases`
export const DISCORD_URL = 'https://discord.gg/FrWVe2dSGj'
/** Where a bond is bought for the inn's maker; null hides the ask in the bar and the footer. */
export const DONATE_URL: string | null = 'https://ko-fi.com/jollyboarinn'
export const WIKI_URL = 'https://oldschool.runescape.wiki'

/** Whether `link` is safe to open from a page: a stored link may be anything a player typed. */
export function isHttpsLink(link: string): boolean {
  try {
    return new URL(link).protocol === 'https:'
  } catch {
    return false
  }
}

/** `0.10.0` reads as `0.10`; a fix release keeps its patch number. */
export function versionLabel(version: string): string {
  return version.replace(/\.0$/, '')
}

export const VERSION_LABEL = versionLabel(__APP_VERSION__)

/** Exactly what is running, since most updates keep the version: `v1.1.0 · build 24 Dec 2026 (a1b2c3d)`. */
export function buildLabel(version: string, build: typeof __APP_BUILD__): string {
  if (build === null) return `v${version}`
  const date = new Date(build.timestamp * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return `v${version} · build ${date} (${build.commit})`
}

export const BUILD_LABEL = buildLabel(__APP_VERSION__, __APP_BUILD__)
