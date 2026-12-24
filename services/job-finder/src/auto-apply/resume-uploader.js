const path = require('path');
const fs = require('fs');

async function uploadResume(page, resumePath) {
  if (!resumePath || !fs.existsSync(resumePath)) {
    console.log('[ResumeUploader] No resume file found at:', resumePath);
    return false;
  }

  try {
    // Look for file input elements
    const fileInputs = await page.$$('input[type="file"]');

    for (const input of fileInputs) {
      const accept = await input.getAttribute('accept') || '';
      const name = (await input.getAttribute('name') || '').toLowerCase();
      const id = (await input.getAttribute('id') || '').toLowerCase();

      // Check if this looks like a resume upload
      const isResume = accept.includes('.pdf') ||
        accept.includes('.doc') ||
        name.includes('resume') ||
        name.includes('cv') ||
        name.includes('file') ||
        id.includes('resume') ||
        id.includes('cv') ||
        id.includes('upload');

      if (isResume || fileInputs.length === 1) {
        await input.setInputFiles(resumePath);
        console.log('[ResumeUploader] Resume uploaded successfully');
        // Wait for upload processing
        await page.waitForTimeout(2000);
        return true;
      }
    }

    // Try clicking upload buttons as fallback
    const uploadBtns = await page.$$('button:has-text("Upload"), button:has-text("resume"), label:has-text("Upload"), label:has-text("resume"), [class*="upload"]');
    if (uploadBtns.length > 0) {
      const [fileChooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null),
        uploadBtns[0].click()
      ]);
      if (fileChooser) {
        await fileChooser.setFiles(resumePath);
        await page.waitForTimeout(2000);
        console.log('[ResumeUploader] Resume uploaded via file chooser');
        return true;
      }
    }

    console.log('[ResumeUploader] No resume upload field found');
    return false;
  } catch (error) {
    console.error('[ResumeUploader] Error:', error.message);
    return false;
  }
}

module.exports = { uploadResume };
