const TOKEN_KEY = 'sigrcmax_stream_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function extractErrorMessage(payload, fallback = 'Something went wrong. Please try again.') {
  if (!payload) return fallback;
  if (typeof payload === 'string') return payload.trim() || fallback;

  const detail = payload.detail ?? payload.message ?? payload.error;
  if (typeof detail === 'string') return detail.trim() || fallback;

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const field = Array.isArray(item.loc)
            ? item.loc.filter((part) => part !== 'body' && part !== 'query').join('.')
            : '';
          const msg = item.msg || item.message || JSON.stringify(item);
          return field ? `${field}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean);
    if (messages.length) return messages.join(' • ');
  }

  if (detail && typeof detail === 'object') {
    return detail.msg || detail.message || JSON.stringify(detail);
  }

  return fallback;
}

export async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res;
  try {
    res = await fetch(path, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('Network error: Unable to reach SIGRCMAX Stream server.');
  }

  let data = null;
  let textFallback = '';
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    try {
      textFallback = await res.text();
    } catch {
      textFallback = '';
    }
  }

  if (!res.ok) {
    const msg = extractErrorMessage(
      data,
      res.status >= 500
        ? `Server error (${res.status}). If Render is waking up, wait a few seconds and retry.`
        : textFallback && textFallback.length < 180
          ? textFallback
          : `Request failed (${res.status})`
    );
    const err = new Error(msg);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data || {};
}

export function uploadWithProgress(url, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      let json = null;
      try {
        json = JSON.parse(xhr.responseText || '{}');
      } catch {
        json = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(json || {});
      } else {
        reject(
          new Error(
            extractErrorMessage(
              json,
              xhr.status >= 500
                ? `Server error (${xhr.status}) during upload.`
                : `Upload failed (${xhr.status})`
            )
          )
        );
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(formData);
  });
}
