const BaseStrategy = require('./base');

class GenericStrategy extends BaseStrategy {
  constructor() {
    super('generic');
  }

  async apply(page, job, profile, applicationId) {
    await this.log(applicationId, 'navigate', `Opening ${job.apply_link}`);
    await this.navigateTo(page, job.apply_link);
    await this.log(applicationId, 'page_loaded', 'Job page loaded', page);

    // Check for CAPTCHA
    const captcha = await this.checkCaptcha(page);
    if (!captcha.solved) {
      return { success: false, reason: 'captcha_unsolved' };
    }

    // Try to find and click an Apply button
    const applyClicked = await this.clickButton(page, [
      'a:has-text("Apply")',
      'button:has-text("Apply")',
      'a:has-text("Apply Now")',
      'button:has-text("Apply Now")',
      'a:has-text("Apply for this job")',
      'button:has-text("Submit Application")',
      '[class*="apply"]',
      '#apply'
    ]);

    if (!applyClicked) {
      await this.log(applicationId, 'no_apply_button', 'Could not find apply button on external site', page);
      return { success: false, reason: 'no_apply_button' };
    }

    await this.log(applicationId, 'clicked_apply', 'Clicked apply button');
    await page.waitForTimeout(3000);

    // Check for new tab
    const pages = page.context().pages();
    const applyPage = pages[pages.length - 1];

    // Fill form
    const filled = await this.fillFormFields(applyPage, profile);
    await this.log(applicationId, 'filled_form', `Filled ${filled} fields`);

    // Upload resume
    await this.uploadResumeFile(applyPage, profile.resume_path);

    // Try to submit
    const submitted = await this.clickButton(applyPage, [
      'button:has-text("Submit")',
      'button[type="submit"]',
      'input[type="submit"]',
      'button:has-text("Apply")',
      'button:has-text("Send Application")'
    ]);

    if (submitted) {
      await page.waitForTimeout(3000);
      await this.log(applicationId, 'submitted', 'Application submitted', applyPage);
      return { success: true };
    }

    await this.log(applicationId, 'generic_attempt', 'Attempted generic apply flow', applyPage);
    return { success: false, reason: 'generic_flow_incomplete' };
  }
}

module.exports = GenericStrategy;
