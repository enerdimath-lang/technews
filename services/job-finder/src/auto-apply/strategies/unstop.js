const BaseStrategy = require('./base');

class UnstopStrategy extends BaseStrategy {
  constructor() {
    super('unstop');
  }

  async apply(page, job, profile, applicationId) {
    await this.log(applicationId, 'navigate', `Opening ${job.apply_link}`);
    await this.navigateTo(page, job.apply_link);
    await this.log(applicationId, 'page_loaded', 'Job page loaded', page);

    // Click Apply/Register button
    const applyClicked = await this.clickButton(page, [
      'button:has-text("Apply Now")',
      'button:has-text("Apply")',
      'a:has-text("Apply Now")',
      '.apply-btn',
      'button:has-text("Register")'
    ]);

    if (!applyClicked) {
      await this.log(applicationId, 'no_apply_button', 'Could not find apply button', page);
      return { success: false, reason: 'no_apply_button' };
    }

    await this.log(applicationId, 'clicked_apply', 'Clicked apply button');
    await page.waitForTimeout(3000);

    // Fill form fields
    const filled = await this.fillFormFields(page, profile);
    await this.log(applicationId, 'filled_form', `Filled ${filled} fields`);

    // Upload resume
    await this.uploadResumeFile(page, profile.resume_path);

    // Check for CAPTCHA
    const captcha = await this.checkCaptcha(page);
    if (!captcha.solved) {
      return { success: false, reason: 'captcha_unsolved' };
    }

    // Submit
    const submitted = await this.clickButton(page, [
      'button:has-text("Submit")',
      'button[type="submit"]',
      'input[type="submit"]',
      'button:has-text("Apply")',
      'button:has-text("Register")'
    ]);

    if (submitted) {
      await page.waitForTimeout(3000);
      await this.log(applicationId, 'submitted', 'Application submitted', page);
      return { success: true };
    }

    await this.log(applicationId, 'submit_failed', 'Could not find submit button', page);
    return { success: false, reason: 'no_submit_button' };
  }
}

module.exports = UnstopStrategy;
