import type { ShotNameOut } from '@/types/api'

/** Extensions the version upload accepts, matching the backend. */
export const ALLOWED_VERSION_EXTENSIONS = ['mp4', 'jpg', 'jpeg', 'png']

/**
 * The version name the backend derives from a file: its name without the
 * last extension (`PRJ_0010.final_v01.png` -> `PRJ_0010.final_v01`).
 */
export function versionNameFromFile(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 ? fileName.slice(0, dot) : fileName
}

export function isAllowedVersionFile(fileName: string): boolean {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? ''
  return ALLOWED_VERSION_EXTENSIONS.includes(extension)
}

const ALPHANUMERIC = /[0-9A-Za-z]/

/**
 * Whether `shotName` is a prefix of `versionName` followed by a separator
 * or the end of the name. The boundary keeps `PRJ_001` from matching
 * `PRJ_0010_v02`.
 */
function matchesPrefix(versionName: string, shotName: string): boolean {
  if (shotName === '' || !versionName.startsWith(shotName)) return false
  const next = versionName[shotName.length]
  return next === undefined || !ALPHANUMERIC.test(next)
}

/**
 * The shot a version name belongs to: the longest shot name that is a
 * prefix of `versionName`, or null when nothing matches. Shot names are
 * unique, so the longest match is unambiguous.
 */
export function matchShotForVersion(
  versionName: string,
  shots: readonly ShotNameOut[],
): ShotNameOut | null {
  let best: ShotNameOut | null = null
  for (const shot of shots) {
    if (!matchesPrefix(versionName, shot.name)) continue
    if (best === null || shot.name.length > best.name.length) best = shot
  }
  return best
}
