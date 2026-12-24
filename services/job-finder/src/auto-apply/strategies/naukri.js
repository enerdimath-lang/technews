const BaseStrategy = require('./base');

class NaukriStrategy extends BaseStrategy {
  constructor() {
    super('naukri');
  }

  async apply(page, job, profile, applicationId) {
    await this.log(applicationId, 'navigate', `Opening ${job.apply_link}`);
    await this.navigateTo(page, job.apply_link);
    await this.log(applicationId, 'page_loaded', 'Job page loaded', page);

    // Check if already applied
    const alreadyApplied = await page.$('text=Already Applied, .already-applied');
    if (alreadyApplied) {
      await this.log(applicationId, 'already_applied', 'Already applied');
      return { success: false, reason: 'already_applied' };
    }

    // Click Apply button
    const applyClicked = await this.clickButton(page, [
      'button#apply-button',
      'button:has-text("Apply")',
      '.apply-button',
      'a:has-text("Apply on company site")',
      'button:has-text("Apply on company site")'
    ]);

    if (!applyClicked) {
      await this.log(applicationId, 'no_apply_button', 'Could not find apply button', page);
      return { success: false, reason: 'no_apply_button' };
    }

    await this.log(applicationId, 'clicked_apply', 'Clicked apply button');
    await page.waitForTimeout(3000);

    // Check for chatbot/confirmation dialog
    const confirmBtn = await page.$('button:has-text("Submit"), button:has-text("Apply"), button:has-text("Confirm")');
    if (confirmBtn) {
      await confirmBtn.click();
      await page.waitForTimeout(2000);
      await this.log(applicationId, 'confirmed', 'Confirmed application');
    }

    // Handle any questionnaire
    await this.fillFormFields(page, profile);

    // Check for CAPTCHA
    const captcha = await this.checkCaptcha(page);
    if (!captcha.solved) {
      return { success: false, reason: 'captcha_unsolved' };
    }

    await this.log(applicationId, 'completed', 'Application completed', page);
    return { success: true };
  }
}

module.exports = NaukriStrategy;
