/**
 * API Service for Guidely Chrome Extension
 *
 * Communicates with the Guidely FastAPI backend using Fetch.
 */

const API_BASE_URL_DEFAULT = 'http://localhost:8000';
let cachedApiBaseUrl = null;

async function getApiBaseUrl() {
  if (cachedApiBaseUrl) return cachedApiBaseUrl;
  try {
    const result = await chrome.storage.local.get('apiBaseUrl');
    cachedApiBaseUrl = result.apiBaseUrl || API_BASE_URL_DEFAULT;
  } catch (_) {
    cachedApiBaseUrl = API_BASE_URL_DEFAULT;
  }
  return cachedApiBaseUrl;
}

function invalidateApiBaseUrlCache() {
  cachedApiBaseUrl = null;
}

async function apiUrl(path) {
  const base = await getApiBaseUrl();
  return `${base}${path}`;
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

async function fetchWithRetry(url, options = {}, { maxAttempts = 3 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (response.ok) return response;
      if (!isRetryableStatus(response.status) || attempt === maxAttempts) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          `Request failed: ${response.status} ${response.statusText}. ${errorData.detail || ''}`
        );
      }
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts) throw err;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError || new Error('Request failed');
}

async function createDemo(title, language = 'en', branding = {}) {
  const response = await fetchWithRetry(await apiUrl('/api/demos'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      language,
      accent_color: branding.accent_color ?? '#7F77DD',
      theme: branding.theme ?? 'light',
      author_name: branding.author_name ?? null,
      cta_text: branding.cta_text ?? null,
      cta_url: branding.cta_url ?? null,
      cta_color: branding.cta_color ?? null
    })
  });
  return response.json();
}

async function createStepMetadata(demo_id, stepData) {
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}/steps/metadata`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(stepData)
  });
  return response.json();
}

async function createStep(demo_id, stepData, screenshotFile = null, videoFile = null) {
  const formData = new FormData();
  formData.append('step_number', stepData.step_number);
  if (stepData.action != null) formData.append('action', stepData.action);
  if (stepData.element != null) formData.append('element', stepData.element);
  if (stepData.coord_x != null) formData.append('coord_x', stepData.coord_x);
  if (stepData.coord_y != null) formData.append('coord_y', stepData.coord_y);
  if (stepData.viewport_width != null) formData.append('viewport_width', stepData.viewport_width);
  if (stepData.viewport_height != null) formData.append('viewport_height', stepData.viewport_height);
  if (stepData.hotspot_text != null) formData.append('hotspot_text', stepData.hotspot_text);
  if (screenshotFile) {
    const ext = screenshotFile.type === 'image/jpeg' ? 'jpg' : 'png';
    formData.append('screenshot', screenshotFile, `screenshot.${ext}`);
  }
  if (videoFile) {
    const videoName = videoFile.type?.includes('webm') ? 'step.webm' : 'step.mp4';
    formData.append('video', videoFile, videoName);
  }
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}/steps`), {
    method: 'POST',
    body: formData
  });
  return response.json();
}

async function uploadStepScreenshot(demo_id, step_id, screenshotFile) {
  const formData = new FormData();
  const ext = screenshotFile.type === 'image/jpeg' ? 'jpg' : 'png';
  formData.append('screenshot', screenshotFile, `screenshot.${ext}`);
  const response = await fetchWithRetry(
    await apiUrl(`/api/demos/${demo_id}/steps/${step_id}/screenshot`),
    { method: 'PATCH', body: formData }
  );
  return response.json();
}

async function uploadStepVideo(demo_id, step_id, videoFile) {
  const formData = new FormData();
  const videoName = videoFile.type?.includes('webm') ? 'step.webm' : 'step.mp4';
  formData.append('video', videoFile, videoName);
  const response = await fetchWithRetry(
    await apiUrl(`/api/demos/${demo_id}/steps/${step_id}/video`),
    { method: 'PATCH', body: formData }
  );
  return response.json();
}

async function uploadViaSpec(uploadSpec, blob, fallbackFilename) {
  if (!uploadSpec || !blob) throw new Error('Missing upload spec or blob');
  const base = await getApiBaseUrl();
  const url = uploadSpec.url.startsWith('http') ? uploadSpec.url : `${base}${uploadSpec.url}`;
  const method = (uploadSpec.method || 'PATCH').toUpperCase();

  if (uploadSpec.multipart) {
    const formData = new FormData();
    const field = uploadSpec.field || (fallbackFilename?.includes('webm') ? 'video' : 'screenshot');
    formData.append(field, blob, fallbackFilename);
    const response = await fetchWithRetry(url, { method, body: formData });
    return response.json();
  }

  const headers = { ...(uploadSpec.headers || {}) };
  if (!headers['Content-Type'] && blob.type) headers['Content-Type'] = blob.type;
  const response = await fetchWithRetry(url, { method, headers, body: blob });
  if (response.status === 204) return {};
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch (_) { return {}; }
}

async function confirmStepMedia(demo_id, step_id, { expect } = {}) {
  let path = `/api/demos/${demo_id}/steps/${step_id}/confirm`;
  if (expect) path += `?expect=${encodeURIComponent(expect)}`;
  const response = await fetchWithRetry(
    await apiUrl(path),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
  );
  return response.json();
}

async function completeDemo(demo_id) {
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'completed' })
  });
  return response.json();
}

async function updateDemoStatus(demo_id, status) {
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  return response.json();
}

async function updateDemo(demo_id, videoFile, status = null) {
  const formData = new FormData();
  formData.append('video', videoFile, videoFile.type?.includes('webm') ? 'video.webm' : 'video.mp4');
  if (status != null) formData.append('status', status);
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}/video`), {
    method: 'PATCH',
    body: formData
  });
  return response.json();
}

async function getDemo(demo_id) {
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}`));
  return response.json();
}

async function getDemoSteps(demo_id) {
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}/steps`));
  return response.json();
}

async function getDemoSyncStatus(demo_id) {
  const response = await fetchWithRetry(await apiUrl(`/api/demos/${demo_id}/sync-status`));
  return response.json();
}

function dataUrlToBlob(dataUrl) {
  const arr = dataUrl.split(',');
  const mime = arr[0].match(/:(.*?);/)[1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], { type: mime });
}

async function checkBackendHealth() {
  try {
    const response = await fetch(await apiUrl('/health'), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' }
    });
    return response.ok;
  } catch (_) {
    return false;
  }
}

if (typeof self !== 'undefined') {
  self.ApiService = {
    createDemo,
    createStepMetadata,
    createStep,
    uploadStepScreenshot,
    uploadStepVideo,
    uploadViaSpec,
    confirmStepMedia,
    completeDemo,
    updateDemoStatus,
    updateDemo,
    getDemo,
    getDemoSteps,
    getDemoSyncStatus,
    dataUrlToBlob,
    checkBackendHealth,
    getApiBaseUrl,
    invalidateApiBaseUrlCache,
    fetchWithRetry,
    API_BASE_URL_DEFAULT
  };
}
