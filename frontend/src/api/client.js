import { clearSessionJobState } from '../utils/sessionState';

const BASE_URL = 'https://taskforge-oy9r.onrender.com/api';

export const apiClient = {
  async fetch(endpoint, options = {}) {
    const token = localStorage.getItem('taskforge_token');
    const headers = {
      ...options.headers,
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    const data = await response.json();

    if (!response.ok) {
      if (response.status === 401 && endpoint !== '/auth/login' && endpoint !== '/auth/signup') {
        localStorage.removeItem('taskforge_token');
        clearSessionJobState();
        window.location.href = '/login';
      }
      throw new Error(data.message || 'Something went wrong');
    }

    return data;
  },

  get(endpoint) {
    return this.fetch(endpoint);
  },

  post(endpoint, body) {
    return this.fetch(endpoint, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  }
};
