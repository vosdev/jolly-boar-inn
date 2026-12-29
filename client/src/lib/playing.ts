/**
 * Whether this tab was in the middle of a game before a refresh, so that the page behind it
 * need not wait for the server to say so. Kept by the page's path, for this tab alone.
 */

const KEY = 'jbi:playing'

/** Remember that a game is being played at `path`, or with null that none is. */
export function rememberPlaying(path: string | null): void {
  try {
    if (path === null) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, path)
  } catch {
    // Storage denied: a refresh starts from the page's own look.
  }
}

/** True when a game was being played at `path` when this tab last knew. */
export function wasPlaying(path: string): boolean {
  try {
    return sessionStorage.getItem(KEY) === path
  } catch {
    return false
  }
}
