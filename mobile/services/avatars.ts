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
export type AvatarChoice = AvatarId | 'account-photo';

export function accountPhotoUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export function defaultAvatar(choice: AvatarChoice | null, photo?: string): AvatarChoice {
  return choice ?? (photo ? 'account-photo' : 'initials');
}

export function parseAvatarId(value?: string): AvatarId {
  return value && Object.prototype.hasOwnProperty.call(AVATARS, value) ? value as AvatarId : 'initials';
}
