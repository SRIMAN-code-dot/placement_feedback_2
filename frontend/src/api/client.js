export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function parse(res) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const isAuthAttempt = /\/api\/auth\/(login|student-login|register|google)/.test(res.url);
    if (res.status === 401 && !isAuthAttempt) {
      onUnauthorized();
    }
    throw new ApiError(res.status, body.error || 'Request failed.');
  }
  return body;
}

const base = {
  credentials: 'same-origin',
  headers: { 'X-Requested-With': 'fetch' },
};

export const api = {
  get: (url) => fetch(url, base).then(parse),
  post: (url, data) =>
    fetch(url, {
      ...base,
      method: 'POST',
      headers: { ...base.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {}),
    }).then(parse),
  put: (url, data) =>
    fetch(url, {
      ...base,
      method: 'PUT',
      headers: { ...base.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {}),
    }).then(parse),
  del: (url) => fetch(url, { ...base, method: 'DELETE' }).then(parse),
  upload(method, url, formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      xhr.setRequestHeader('X-Requested-With', 'fetch');
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress?.(e.loaded / e.total);
      };
      xhr.onerror = () => reject(new ApiError(0, 'Network error — please check your connection.'));
      xhr.onload = () => {
        let body = {};
        try { body = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else {
          if (xhr.status === 401) onUnauthorized();
          reject(new ApiError(xhr.status, body.error || 'Upload failed.'));
        }
      };
      xhr.send(formData);
    });
  },
};
