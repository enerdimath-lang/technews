// For actions the user clicks: a refusal must show up as an error, not look
// like success.
async function must(request) {
  const data = await request;
  if (!data.success) throw new Error(data.error || 'The server refused the request');
  return data;
}

// Text from job sites and emails is data, never markup.
function el(tag, props = {}, ...children) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return n;
}
function link(href, text) {
  if (!/^https?:\/\//i.test(href || '')) return document.createTextNode(text);
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: text });
}

const API = {
  /** Downloads a file, or throws the server's own message. */
  async download(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'download';
    const href = URL.createObjectURL(await res.blob());
    el('a', { href, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  },

  async get(url) {
    const res = await fetch(url);
    return res.json();
  },

  async post(url, body = {}) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return res.json();
  },

  async put(url, body = {}) {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return res.json();
  },

  async patch(url, body = {}) {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return res.json();
  },

  async uploadFile(url, formData) {
    const res = await fetch(url, {
      method: 'POST',
      body: formData
    });
    return res.json();
  },

  // Jobs
  getJobs(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return must(this.get(`/api/jobs${qs ? '?' + qs : ''}`));
  },

  fetchJobs() {
    return must(this.post('/api/jobs/fetch'));
  },

  getDailyQueue(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return must(this.get(`/api/jobs/daily-queue${qs ? '?' + qs : ''}`));
  },

  getSources() {
    return this.get('/api/jobs/sources');
  },

  getCompanyStats() {
    return this.get('/api/companies/stats');
  },

  // Applications
  getApplications(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/api/applications${qs ? '?' + qs : ''}`);
  },

  getApplicationLogs(id) {
    return this.get(`/api/applications/${id}/logs`);
  },

  skipJob(jobId) {
    return must(this.post(`/api/applications/${jobId}/skip`));
  },

  saveJob(jobId) {
    return must(this.post(`/api/applications/${jobId}/save`));
  },

  ignoreJob(jobId) {
    return must(this.post(`/api/applications/${jobId}/ignore`));
  },

  markApplied(jobId) {
    return must(this.post(`/api/applications/${jobId}/applied`));
  },

  updateApplication(jobId, body) {
    return this.patch(`/api/applications/${jobId}`, body);
  },

  // Resume tailoring (Phase 11)
  tailorResumePreview(jobId) {
    return this.post('/api/resume/tailor', { jobId });
  },
  saveResumeVersion(jobId, notes = '', label = '') {
    return this.post('/api/resume/versions', { jobId, notes, label });
  },
  listResumeVersions(jobId = null) {
    const q = jobId ? `?jobId=${jobId}` : '';
    return this.get(`/api/resume/versions${q}`);
  },
  resumeVersionDownloadUrl(id, format = 'html') {
    return `/api/resume/versions/${id}/download?format=${format}`;
  },

  autoFill(jobId, { force = false } = {}) {
    return this.post(`/api/applications/${jobId}/auto-fill${force ? '?force=1' : ''}`);
  },

  runAutoApply(maxApplications = 5) {
    return this.post('/api/applications/auto-apply/run', { maxApplications });
  },

  getAutoApplyStatus() {
    return this.get('/api/applications/auto-apply/status');
  },

  // Profile
  getProfile() {
    return this.get('/api/profile');
  },

  updateProfile(data) {
    return this.put('/api/profile', data);
  },

  uploadResume(file) {
    const formData = new FormData();
    formData.append('resume', file);
    return this.uploadFile('/api/profile/resume', formData);
  }
};

/** A Date (default: now) as YYYY-MM-DD on the user's clock, not in UTC. */
function localDay(v = new Date()) {
  const d = new Date(v);
  return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
