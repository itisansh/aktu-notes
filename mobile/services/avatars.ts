export const AVATARS = {
  initials: 'Initials',
  reader: 'Reader',
  artist: 'Artist',
  explorer: 'Explorer',
  cat: 'Cat',
  fox: 'Fox',
  bear: 'Bear'
} as const;

export type AvatarId = keyof typeof AVATARS;

export function parseAvatarId(value?: string): AvatarId {
  return value && Object.prototype.hasOwnProperty.call(AVATARS, value) ? value as AvatarId : 'initials';
}
