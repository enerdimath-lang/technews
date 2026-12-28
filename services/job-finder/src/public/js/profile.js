let currentProfile = {};

async function loadProfile() {
  try {
    const data = await API.getProfile();
    currentProfile = data.profile || {};

    document.getElementById('full_name').value = currentProfile.full_name || '';
    document.getElementById('email').value = currentProfile.email || '';
    document.getElementById('phone').value = currentProfile.phone || '';
    document.getElementById('location').value = currentProfile.location || '';
    document.getElementById('summary').value = currentProfile.summary || '';
    document.getElementById('skills').value = (currentProfile.skills || []).join(', ');
    document.getElementById('linkedin_url').value = currentProfile.linkedin_url || '';
    document.getElementById('github_url').value = currentProfile.github_url || '';
    document.getElementById('portfolio_url').value = currentProfile.portfolio_url || '';

    // Resume status
    updateResumeStatus(currentProfile.resume_path);

    // Experience & Education
    renderExperience(currentProfile.experience || []);
    renderEducation(currentProfile.education || []);
  } catch (error) {
    showAlert('Error loading profile: ' + error.message, 'danger');
  }
}

function updateResumeStatus(resumePath) {
  const el = document.getElementById('resumeStatus');
  if (resumePath) {
    const filename = resumePath.split(/[/\\]/).pop();
    el.innerHTML = '<strong>Resume uploaded:</strong> ' + esc(filename);
    el.style.background = 'light-dark(#d4edda, #12382a)';
    el.style.color = 'light-dark(#155724, #7ee2a8)';
  } else {
    el.innerHTML = 'No resume uploaded';
    el.style.background = 'light-dark(#f8d7da, #45202a)';
    el.style.color = 'light-dark(#721c24, #f9a8b0)';
  }
}

// Show selected file name when user picks a file
document.getElementById('resumeFile').addEventListener('change', function() {
  const fileLabel = document.getElementById('selectedFile');
  if (this.files && this.files[0]) {
    fileLabel.textContent = this.files[0].name;
    fileLabel.style.color = 'var(--link)';
    fileLabel.style.fontWeight = '600';
  } else {
    fileLabel.textContent = 'No file selected';
    fileLabel.style.color = 'var(--text-light)';
    fileLabel.style.fontWeight = 'normal';
  }
});

// Save profile
document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('saveBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const data = {
      full_name: document.getElementById('full_name').value,
      email: document.getElementById('email').value,
      phone: document.getElementById('phone').value,
      location: document.getElementById('location').value,
      summary: document.getElementById('summary').value,
      skills: document.getElementById('skills').value.split(',').map(s => s.trim()).filter(Boolean),
      linkedin_url: document.getElementById('linkedin_url').value,
      github_url: document.getElementById('github_url').value,
      portfolio_url: document.getElementById('portfolio_url').value,
      experience: getExperienceData(),
      education: getEducationData()
    };

    const result = await API.updateProfile(data);
    if (result.success) {
      currentProfile = result.profile;
      renderExperience(currentProfile.experience || []);
      showAlert('Profile updated successfully!', 'success');
    } else {
      showAlert('Failed to update profile: ' + (result.error || 'Unknown error'), 'danger');
    }
  } catch (error) {
    showAlert('Error saving profile: ' + error.message, 'danger');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Profile';
  }
});

// Upload resume
document.getElementById('resumeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const file = document.getElementById('resumeFile').files[0];
  if (!file) {
    showAlert('Please select a resume file first (PDF, DOC, or DOCX)', 'danger');
    return;
  }

  const btn = document.getElementById('uploadBtn');
  btn.disabled = true;
  btn.textContent = 'Uploading...';

  try {
    const result = await API.uploadResume(file);
    if (result.success) {
      showAlert('Resume uploaded successfully!', 'success');
      updateResumeStatus(result.path);
    } else {
      showAlert('Failed to upload: ' + (result.error || 'Unknown error'), 'danger');
    }
  } catch (error) {
    showAlert('Error uploading resume: ' + error.message, 'danger');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Upload Resume';
  }
});

function renderExperience(experiences) {
  const container = document.getElementById('experienceList');
  container.innerHTML = experiences.map((exp, i) => `
    <div style="border:1px solid var(--border); padding:0.8rem; border-radius:6px; margin-bottom:0.5rem;" data-index="${i}">
      <input type="text" placeholder="Title" value="${esc(exp.title || '')}" class="exp-title" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
      <input type="text" placeholder="Company" value="${esc(exp.company || '')}" class="exp-company" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
      <input type="text" placeholder="Duration" value="${esc(exp.duration || '')}" class="exp-duration" style="width:100%; padding:0.3rem;">
      <button class="btn btn-sm btn-danger" style="margin-top:0.3rem;" onclick="this.parentElement.remove()">Remove</button>
    </div>
  `).join('');
}

function renderEducation(education) {
  const container = document.getElementById('educationList');
  container.innerHTML = education.map((edu, i) => `
    <div style="border:1px solid var(--border); padding:0.8rem; border-radius:6px; margin-bottom:0.5rem;" data-index="${i}">
      <input type="text" placeholder="Degree" value="${esc(edu.degree || '')}" class="edu-degree" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
      <input type="text" placeholder="Institution" value="${esc(edu.institution || '')}" class="edu-institution" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
      <input type="text" placeholder="Year" value="${esc(edu.year || '')}" class="edu-year" style="width:100%; padding:0.3rem;">
      <button class="btn btn-sm btn-danger" style="margin-top:0.3rem;" onclick="this.parentElement.remove()">Remove</button>
    </div>
  `).join('');
}

function addExperience() {
  const container = document.getElementById('experienceList');
  const div = document.createElement('div');
  div.style.cssText = 'border:1px solid var(--border); padding:0.8rem; border-radius:6px; margin-bottom:0.5rem;';
  div.innerHTML = `
    <input type="text" placeholder="Title" class="exp-title" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
    <input type="text" placeholder="Company" class="exp-company" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
    <input type="text" placeholder="Duration" class="exp-duration" style="width:100%; padding:0.3rem;">
    <button class="btn btn-sm btn-danger" style="margin-top:0.3rem;" onclick="this.parentElement.remove()">Remove</button>
  `;
  container.appendChild(div);
}

function addEducation() {
  const container = document.getElementById('educationList');
  const div = document.createElement('div');
  div.style.cssText = 'border:1px solid var(--border); padding:0.8rem; border-radius:6px; margin-bottom:0.5rem;';
  div.innerHTML = `
    <input type="text" placeholder="Degree" class="edu-degree" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
    <input type="text" placeholder="Institution" class="edu-institution" style="width:100%; margin-bottom:0.3rem; padding:0.3rem;">
    <input type="text" placeholder="Year" class="edu-year" style="width:100%; padding:0.3rem;">
    <button class="btn btn-sm btn-danger" style="margin-top:0.3rem;" onclick="this.parentElement.remove()">Remove</button>
  `;
  container.appendChild(div);
}

function getExperienceData() {
  return [...document.querySelectorAll('#experienceList > div')].map(div => ({
    ...(currentProfile.experience?.[div.dataset.index] || {}), // keep bullets etc. this form does not show
    title: div.querySelector('.exp-title')?.value || '',
    company: div.querySelector('.exp-company')?.value || '',
    duration: div.querySelector('.exp-duration')?.value || ''
  })).filter(e => e.title || e.company);
}

function getEducationData() {
  return [...document.querySelectorAll('#educationList > div')].map(div => ({
    degree: div.querySelector('.edu-degree')?.value || '',
    institution: div.querySelector('.edu-institution')?.value || '',
    year: div.querySelector('.edu-year')?.value || ''
  })).filter(e => e.degree || e.institution);
}

function showAlert(message, type) {
  const alertBox = document.getElementById('alertBox');
  alertBox.innerHTML = `<div class="alert alert-${type}">${esc(message)}</div>`;
  // Scroll to top so user sees the alert
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(() => alertBox.innerHTML = '', 5000);
}

function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

loadProfile();

// Resumes tailored from the Jobs page.
async function loadVersions() {
  const { versions } = await must(API.listResumeVersions());
  document.getElementById('versionsBox').hidden = !versions.length;
  const get = (v, format, text) => el('button', { type: 'button', className: 'btn btn-sm btn-primary', textContent: text, onclick: async e => {
    e.target.disabled = true;
    try { await API.download(API.resumeVersionDownloadUrl(v.id, format)); } catch (err) { showAlert(err.message, 'danger'); }
    e.target.disabled = false;
  } });
  document.getElementById('versions').replaceChildren(
    el('thead', {}, el('tr', {}, ...['Job', 'Company', 'Created', 'Download'].map(t => el('th', { textContent: t })))),
    el('tbody', {}, ...versions.map(v => {
      const cell = el('td', {}, get(v, 'pdf', 'PDF'), ' ', get(v, 'docx', 'Word'));
      return el('tr', {}, el('td', { textContent: v.target_role }), el('td', { textContent: v.target_company }), el('td', { textContent: new Date(v.created_at).toLocaleDateString() }), cell);
    })));
}
loadVersions().catch(err => showAlert('Could not load your tailored resumes: ' + err.message, 'danger'));
