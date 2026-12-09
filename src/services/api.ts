export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export type ResourceType =
  | 'Notes'
  | 'PDFs'
  | 'Presentations'
  | 'Assignments'
  | 'Question Papers'
  | 'Reference Materials'
  | 'YouTube Links'
  | 'Educational Website Links';

export interface Resource {
  id: string;
  title: string;
  description?: string;
  subject?: string;
  college_name?: string;
  branch_name?: string;
  semester?: string;
  resource_type: ResourceType;
  uploader_name?: string;
  uploader_username?: string;
  upload_date?: string;
  file_type?: string;
  external_url?: string;
}

export interface Profile {
  id: string;
  display_name: string;
  username: string;
  account_type: 'Student' | 'Teacher';
  college_name?: string;
  branch_name?: string;
  semester?: string;
  bio?: string;
  profile_picture?: string;
  average_rating?: number | null;
}

export interface ApiErrorShape {
  detail?: string;
  message?: string;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    let message = 'The service could not complete that request.';
    try {
      const payload = (await response.json()) as ApiErrorShape;
      message = payload.detail || payload.message || message;
    } catch {
      message = response.statusText || message;
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function getResources(query = ''): Promise<Resource[]> {
  return apiFetch<Resource[]>(`/api/resources${query}`);
}

export function getResource(id: string): Promise<Resource> {
  return apiFetch<Resource>(`/api/resources/${encodeURIComponent(id)}`);
}

export function getProfiles(query = ''): Promise<Profile[]> {
  return apiFetch<Profile[]>(`/api/profiles${query}`);
}

export function getProfile(username: string): Promise<Profile> {
  return apiFetch<Profile>(`/api/profiles/${encodeURIComponent(username)}`);
}

export function login(payload: { identifier: string; password: string }): Promise<unknown> {
  return apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function register(payload: Record<string, string>): Promise<unknown> {
  return apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
