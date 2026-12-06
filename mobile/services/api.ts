import { apiURL, authClient } from '../auth-client';
import type {
  AktuResult,
  CataloguePage,
  Material,
  ResultsStatus,
  SourceSummary,
  Subject
} from './types';

const REQUEST_TIMEOUT_MS = 20000;

export type HealthResponse = {
  status: 'ok' | 'unavailable';
  database: 'connected' | 'disconnected';
};

export type AuthConfigResponse = {
  email: boolean;
  google: boolean;
};

export type CurrentUserResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
  };
};

export type AppVersionResponse = {
  latestVersion: string | null;
  minSupportedVersion: string | null;
  apkUrl: string | null;
  releaseNotes: string | null;
};

export type MaterialType = 'notes' | 'handwritten' | 'pyq' | 'syllabus';

export type SourceQuery = {
  type?: MaterialType;
  branch?: string;
  year?: number;
  semester?: number;
  syllabusVersion?: string;
};

export type SubjectQuery = {
  q?: string;
  branch?: string;
  year?: number;
  semester?: number;
  syllabusVersion?: string;
  type?: MaterialType;
  source?: string;
  page?: number;
  limit?: number;
};

export type MaterialQuery = SubjectQuery & {
  subjectId?: string;
};

export class ApiError extends Error {
  status: number;
  underConstruction?: boolean;
  constructor(status: number, message: string, underConstruction = false) {
    super(message);
    this.status = status;
    this.underConstruction = underConstruction;
  }
}

export function apiEndpoint(path: string): string {
  return `${apiURL.replace(/\/+$/, '')}${path}`;
}

export async function sessionHeaders(): Promise<Record<string, string>> {
  const cookie = await authClient.getCookie();
  return cookie ? { Cookie: cookie } : {};
}

function buildQuery(params?: Record<string, string | number | undefined>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

async function apiRequest<T>(
  path: string,
  options: { signal?: AbortSignal; fallbackError?: string } = {}
): Promise<T> {
  const { signal, fallbackError = 'Could not load materials. Please try again.' } = options;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(apiEndpoint(path), {
      headers: await sessionHeaders(),
      signal: controller.signal,
      redirect: 'error'
    });
    if (!response.ok) {
      let body: { error?: string; underConstruction?: boolean } | null = null;
      try {
        body = (await response.json()) as { error?: string; underConstruction?: boolean };
      } catch {}
      const message =
        response.status === 401
          ? 'Please sign in again.'
          : body?.error || fallbackError;
      throw new ApiError(response.status, message, Boolean(body?.underConstruction));
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return apiRequest<T>(path, { signal });
}

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health', {
    signal,
    fallbackError: 'Could not reach server health check.'
  });
}

export function fetchAuthConfig(signal?: AbortSignal): Promise<AuthConfigResponse> {
  return apiRequest<AuthConfigResponse>('/api/auth-config', {
    signal,
    fallbackError: 'Authentication configuration unavailable.'
  });
}

export function fetchCurrentUser(signal?: AbortSignal): Promise<CurrentUserResponse> {
  return apiRequest<CurrentUserResponse>('/api/me', {
    signal,
    fallbackError: 'Could not verify your account.'
  });
}

export function fetchAppVersionMeta(signal?: AbortSignal): Promise<AppVersionResponse> {
  return apiRequest<AppVersionResponse>('/api/app-version', {
    signal,
    fallbackError: 'Could not check app updates.'
  });
}

export function fetchSources(query?: SourceQuery, signal?: AbortSignal): Promise<{ items: SourceSummary[] }> {
  return apiRequest<{ items: SourceSummary[] }>(`/api/sources${buildQuery(query)}`, { signal });
}

export function fetchSubjects(query?: SubjectQuery, signal?: AbortSignal): Promise<CataloguePage<Subject>> {
  return apiRequest<CataloguePage<Subject>>(`/api/subjects${buildQuery(query)}`, { signal });
}

export function fetchSubjectById(id: string, signal?: AbortSignal): Promise<Subject> {
  return apiRequest<Subject>(`/api/subjects/${encodeURIComponent(id)}`, { signal });
}

export function fetchMaterials(query?: MaterialQuery, signal?: AbortSignal): Promise<CataloguePage<Material>> {
  return apiRequest<CataloguePage<Material>>(`/api/materials${buildQuery(query)}`, { signal });
}

export function fetchMaterialById(id: string, signal?: AbortSignal): Promise<Material> {
  return apiRequest<Material>(`/api/materials/${encodeURIComponent(id)}`, { signal });
}

export function materialFileUrl(id: string): string {
  return apiEndpoint(`/api/materials/${encodeURIComponent(id)}/file`);
}

export function fetchResultsStatus(signal?: AbortSignal): Promise<ResultsStatus> {
  return apiRequest<ResultsStatus>('/api/results/status', {
    signal,
    fallbackError: 'Could not check AKTU results status.'
  });
}

export function fetchAktuResult(rollNumber: string, signal?: AbortSignal): Promise<AktuResult> {
  return apiRequest<AktuResult>(
    `/api/results${buildQuery({ rollNumber: rollNumber.trim() })}`,
    {
      signal,
      fallbackError: 'Could not load AKTU results. Please try again.'
    }
  );
}
