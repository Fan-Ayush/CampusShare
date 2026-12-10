export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

// The backend issues a JWT on login/register. It is kept in localStorage so the
// session survives a page refresh and can be replayed as a Bearer token, while
// the httpOnly cookie set by the API is still sent as a fallback.
const AUTH_TOKEN_KEY = 'campusshare_access_token';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // Storage can be unavailable (private mode); the in-memory session still works.
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage failures.
  }
}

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
  account_type: 'Student' | 'Teacher' | 'Admin';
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

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  // FormData bodies must keep the browser-generated multipart boundary, so the
  // JSON Content-Type is only set for regular (JSON) request bodies.
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    let message = 'The service could not complete that request.';
    try {
      const payload = (await response.json()) as ApiErrorShape;
      message = payload.detail || payload.message || message;
    } catch {
      message = response.statusText || message;
    }
    if (response.status === 401) {
      // Missing, expired or invalid token: forget it so the UI signs the user out.
      clearStoredToken();
    }
    throw new ApiError(message, response.status);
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

export interface CreateResourceInput {
  title: string;
  resource_type: ResourceType;
  file: File;
  description?: string;
  subject?: string;
  college_name?: string;
  branch_name?: string;
  semester?: string;
}

/**
 * Upload a new resource. The file and metadata are sent as multipart/form-data;
 * the signed-in user is resolved from the JWT by the backend.
 */
export function createResource(input: CreateResourceInput): Promise<Resource> {
  const formData = new FormData();
  formData.append('title', input.title);
  formData.append('resource_type', input.resource_type);
  formData.append('file', input.file);
  if (input.description) formData.append('description', input.description);
  if (input.subject) formData.append('subject', input.subject);
  if (input.college_name) formData.append('college_name', input.college_name);
  if (input.branch_name) formData.append('branch_name', input.branch_name);
  if (input.semester) formData.append('semester', input.semester);

  return apiFetch<Resource>('/api/resources', { method: 'POST', body: formData });
}

export function deleteResource(id: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/api/resources/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Direct download URL for a resource's stored file. */
export function resourceDownloadUrl(id: string): string {
  return `${API_BASE_URL}/api/resources/${encodeURIComponent(id)}/download`;
}

export function getProfiles(query = ''): Promise<Profile[]> {
  return apiFetch<Profile[]>(`/api/profiles${query}`);
}

export function getProfile(username: string): Promise<Profile> {
  return apiFetch<Profile>(`/api/profiles/${encodeURIComponent(username)}`);
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: Profile;
}

export async function login(payload: { identifier: string; password: string }): Promise<AuthResponse> {
  const result = await apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  storeToken(result.access_token);
  return result;
}

export async function register(payload: Record<string, string>): Promise<AuthResponse> {
  const result = await apiFetch<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  storeToken(result.access_token);
  return result;
}

export function getCurrentUser(): Promise<Profile> {
  return apiFetch<{ user: Profile }>('/api/auth/me').then((response) => response.user);
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<{ message: string }>('/api/auth/logout', { method: 'POST' });
  } finally {
    clearStoredToken();
  }
}
