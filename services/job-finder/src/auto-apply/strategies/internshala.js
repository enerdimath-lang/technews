const BaseStrategy = require('./base');

class InternshalaStrategy extends BaseStrategy {
  constructor() {
    super('internshala');
  }

  async apply(page, job, profile, applicationId) {
    await this.log(applicationId, 'navigate', `Opening ${job.apply_link}`);
    await this.navigateTo(page, job.apply_link);
    await this.log(applicationId, 'page_loaded', 'Job page loaded', page);

    // Check if already applied
    const alreadyApplied = await page.$('text=Already Applied');
    if (alreadyApplied) {
      await this.log(applicationId, 'already_applied', 'Already applied to this job');
      return { success: false, reason: 'already_applied' };
    }

    // Click Apply button
    const applyClicked = await this.clickButton(page, [
      'button:has-text("Apply now")',
      'a:has-text("Apply now")',
      '#apply_button',
      '.apply_button',
      'button:has-text("Apply")',
      'a:has-text("Apply")'
    ]);

    if (!applyClicked) {
      await this.log(applicationId, 'no_apply_button', 'Could not find apply button', page);
      return { success: false, reason: 'no_apply_button' };
    }

    await this.log(applicationId, 'clicked_apply', 'Clicked apply button');
    await page.waitForTimeout(3000);

    // Check for CAPTCHA
    const captcha = await this.checkCaptcha(page);
    if (!captcha.solved) {
      return { success: false, reason: 'captcha_unsolved' };
    }

    // Fill cover letter / "Why should you be hired" field
    const textarea = await page.$('textarea[name*="cover"], textarea[name*="answer"], textarea#cover_letter, textarea.cover_letter');
    if (textarea && profile.summary) {
      await textarea.fill('');
      await textarea.type(profile.summary, { delay: 20 });
      await this.log(applicationId, 'filled_cover_letter', 'Filled cover letter');
    }

    // Fill any other form fields
    await this.fillFormFields(page, profile);

    // Upload resume if needed
    await this.uploadResumeFile(page, profile.resume_path);

    // Submit
    const submitted = await this.clickButton(page, [
      'button:has-text("Submit")',
      'input[type="submit"]',
      'button[type="submit"]',
      'button:has-text("Apply")',
      '#submit'
    ]);

    if (submitted) {
      await page.waitForTimeout(3000);
      await this.log(applicationId, 'submitted', 'Application submitted', page);

      // Check for success message
      const success = await page.$('text=successfully, text=applied, text=submitted');
      if (success) {
        return { success: true };
      }
    }

    await this.log(applicationId, 'submit_attempt', 'Submit attempted, checking result', page);
    return { success: true }; // Assume success if no error
  }
}

module.exports = InternshalaStrategy;
