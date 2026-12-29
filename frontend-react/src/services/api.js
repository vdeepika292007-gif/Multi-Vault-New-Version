import { handleLocalRequest } from './localVault';

const configuredApiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${configuredApiUrl}/api`;

function shouldUseLocalVaultDirectly() {
  if (configuredApiUrl) return false;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    return true;
  }
  return false;
}

function getToken() {
  return localStorage.getItem('multivault_token') || '';
}

function setToken(token) {
  if (token) {
    localStorage.setItem('multivault_token', token);
  } else {
    localStorage.removeItem('multivault_token');
  }
}

async function request(endpoint, options = {}) {
  const token = getToken();

  if (shouldUseLocalVaultDirectly() || token.startsWith('local:')) {
    return handleLocalRequest(endpoint, options, token);
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('The vault API is unreachable. Check your connection and try again.');
  }

  if (!(response.headers.get('content-type') || '').includes('application/json')) {
    throw new Error('The vault API returned an unexpected response. Try again shortly.');
  }
  const data = await response.json();

  if (!response.ok) {
    const errorMsg = data.error || `HTTP error ${response.status}`;
    const err = new Error(errorMsg);
    err.status = response.status;
    err.code = data.code;
    throw err;
  }

  return data;
}

export const api = {
  getToken,
  setToken,

  // Auth
  openDemo: () => handleLocalRequest('/auth/demo', { method: 'POST' }),
  register: (name, email, password) =>
    request('/auth/register', { method: 'POST', body: { name, email, password } }),
  login: (email, password) =>
    request('/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => {
    return request('/auth/logout', { method: 'POST' }).catch(() => ({}));
  },
  getMe: () => request('/auth/me'),

  // Notes
  getNotes: (params = {}, signal) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.tag) query.set('tag', params.tag);
    if (params.sort) query.set('sort', params.sort);
    const qs = query.toString();
    return request(`/notes${qs ? `?${qs}` : ''}`, { signal });
  },
  getNote: (id, signal) => request(`/notes/${id}`, { signal }),
  createNote: (noteData) =>
    request('/notes', { method: 'POST', body: noteData }),
  updateNote: (id, updates) =>
    request(`/notes/${id}`, { method: 'PATCH', body: updates }),
  deleteNote: (id) =>
    request(`/notes/${id}`, { method: 'DELETE' }),

  // Tags
  getTags: (signal) => request('/tags', { signal }),

  // Daily Journal
  getJournalEntry: (date) => request(`/journal?date=${date}`),
  getJournalHistory: () => request('/journal'),
  saveJournalEntry: (date, content, linkedNoteIds = []) =>
    request(`/journal/${date}`, { method: 'PUT', body: { content, linkedNoteIds } }),

  getGraph: (filters = {}, signal) => {
    const query = new URLSearchParams();
    if (filters.explicit !== undefined) query.set('explicit', String(filters.explicit));
    if (filters.contentMentions !== undefined) query.set('contentMentions', String(filters.contentMentions));
    if (filters.sharedTags !== undefined) query.set('sharedTags', String(filters.sharedTags));
    if (filters.sharedResources !== undefined) query.set('sharedResources', String(filters.sharedResources));
    if (filters.compact) query.set('compact', 'true');
    const qs = query.toString();
    return request(`/graph${qs ? `?${qs}` : ''}`, { signal });
  },

  getAiStatus: (signal) => request('/ai/status', { signal }),
  suggestGraphConnections: (noteId, signal) =>
    request('/ai/connections', { method: 'POST', body: { noteId }, signal }),

  // Settings
  getSettings: () => request('/settings'),
  updateSettings: (settings) =>
    request('/settings', { method: 'PATCH', body: settings }),

  // Dashboard
  getDashboard: () => request('/dashboard')
};
