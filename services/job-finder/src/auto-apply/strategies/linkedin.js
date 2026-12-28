const BaseStrategy = require('./base');

class LinkedInStrategy extends BaseStrategy {
  constructor() {
    super('linkedin');
  }

  async apply(page, job, profile, applicationId) {
    await this.log(applicationId, 'navigate', `Opening ${job.apply_link}`);
    await this.navigateTo(page, job.apply_link);
    await this.log(applicationId, 'page_loaded', 'Job page loaded', page);

    // Only handle Easy Apply
    const easyApplyBtn = await page.$('button:has-text("Easy Apply"), button.jobs-apply-button');
    if (!easyApplyBtn) {
      await this.log(applicationId, 'no_easy_apply', 'Not an Easy Apply job, skipping', page);
      return { success: false, reason: 'no_easy_apply' };
    }

    await easyApplyBtn.click();
    await page.waitForTimeout(3000);
    await this.log(applicationId, 'clicked_easy_apply', 'Opened Easy Apply modal');

    // Multi-step form: iterate through steps
    let step = 0;
    const maxSteps = 8;

    while (step < maxSteps) {
      step++;

      // Fill visible form fields
      await this.fillFormFields(page, profile);
      await this.humanDelay(1000, 2000);

      // Upload resume if file input visible
      await this.uploadResumeFile(page, profile.resume_path);

      // Check for "Review" or "Submit" button
      const submitBtn = await page.$('button:has-text("Submit application"), button:has-text("Submit"), button[aria-label*="Submit"]');
      if (submitBtn && await submitBtn.isVisible()) {
        await submitBtn.click();
        await page.waitForTimeout(3000);
        await this.log(applicationId, 'submitted', 'Application submitted', page);
        return { success: true };
      }

      // Click "Next" or "Review"
      const nextBtn = await page.$('button:has-text("Next"), button:has-text("Review"), button:has-text("Continue"), button[aria-label*="Continue"]');
      if (nextBtn && await nextBtn.isVisible()) {
        await nextBtn.click();
        await page.waitForTimeout(2000);
        await this.log(applicationId, `step_${step}`, 'Moved to next step');
        continue;
      }

      // Check for errors or additional questions
      const error = await page.$('.artdeco-inline-feedback--error');
      if (error) {
        const errorText = await error.textContent();
        await this.log(applicationId, 'form_error', errorText, page);
        return { success: false, reason: 'form_error' };
      }

      break;
    }

    await this.log(applicationId, 'completed', 'Finished LinkedIn apply flow', page);
    return { success: true };
  }
}

module.exports = LinkedInStrategy;
