import { describe, expect, it } from 'vitest'
import {
  isAllowedVersionFile,
  matchShotForVersion,
  versionNameFromFile,
} from '@/utils/versionBatchUpload'
import type { ShotNameOut } from '@/types/api'

function shots(...names: string[]): ShotNameOut[] {
  return names.map((name, index) => ({ id: index + 1, name }))
}

describe('versionNameFromFile', () => {
  it('drops the last extension only', () => {
    expect(versionNameFromFile('PRJ_0010_v02.mp4')).toBe('PRJ_0010_v02')
    expect(versionNameFromFile('PRJ_0010.final_v01.png')).toBe('PRJ_0010.final_v01')
  })

  it('keeps a name that has no extension', () => {
    expect(versionNameFromFile('clip')).toBe('clip')
  })
})

describe('isAllowedVersionFile', () => {
  it('accepts the backend extensions case-insensitively', () => {
    expect(isAllowedVersionFile('a.mp4')).toBe(true)
    expect(isAllowedVersionFile('a.JPG')).toBe(true)
    expect(isAllowedVersionFile('a.jpeg')).toBe(true)
    expect(isAllowedVersionFile('a.png')).toBe(true)
  })

  it('rejects everything else', () => {
    expect(isAllowedVersionFile('a.mov')).toBe(false)
    expect(isAllowedVersionFile('a.exr')).toBe(false)
    expect(isAllowedVersionFile('a')).toBe(false)
  })
})

describe('matchShotForVersion', () => {
  it('matches a shot whose name is a prefix followed by a separator', () => {
    const result = matchShotForVersion('PRJ_0010_v02', shots('PRJ_0010', 'PRJ_0020'))

    expect(result?.name).toBe('PRJ_0010')
  })

  it('matches an exact name', () => {
    const result = matchShotForVersion('PRJ_0010', shots('PRJ_0010'))

    expect(result?.name).toBe('PRJ_0010')
  })

  it('prefers the longest matching prefix', () => {
    const result = matchShotForVersion('PRJ_0010_v02', shots('PRJ', 'PRJ_0010'))

    expect(result?.name).toBe('PRJ_0010')
  })

  it('does not match a prefix that runs into more letters', () => {
    const result = matchShotForVersion('PRJ_0010_v02', shots('PRJ_001'))

    expect(result).toBeNull()
  })

  it('returns null when nothing matches', () => {
    expect(matchShotForVersion('OTHER', shots('PRJ_0010'))).toBeNull()
  })

  it('ignores an empty shot name', () => {
    expect(matchShotForVersion('PRJ_0010', shots(''))).toBeNull()
  })
})
