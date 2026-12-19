export const APP_VERSION_FALLBACK = '1.0.2';

export function getAppVersion(raw?: string | null): string {
  return (raw && raw.trim()) || APP_VERSION_FALLBACK;
}

export const CONTACT_EMAIL = 'hnkhbno@gmail.com';
export const OFFICIAL_WEBSITE_URL = 'https://aktunotes.itsansh.xyz';
export const GITHUB_REPO_URL = 'https://github.com/itisansh/aktu-notes';
export const GITHUB_RELEASES_URL = 'https://github.com/itisansh/aktu-notes/releases';
export const GITHUB_LATEST_RELEASE_URL = 'https://github.com/itisansh/aktu-notes/releases/latest';
