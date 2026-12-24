const BaseStrategy = require('./base');

class IndeedStrategy extends BaseStrategy {
  constructor() {
    super('indeed');
  }

  async apply(page, job, profile, applicationId) {
    await this.log(applicationId, 'navigate', `Opening ${job.apply_link}`);
    await this.navigateTo(page, job.apply_link);
    await this.log(applicationId, 'page_loaded', 'Job page loaded', page);

    // Check for CAPTCHA first (Indeed is aggressive)
    const captcha = await this.checkCaptcha(page);
    if (!captcha.solved) {
      return { success: false, reason: 'captcha_unsolved' };
    }

    // Click Apply button
    const applyClicked = await this.clickButton(page, [
      'button#indeedApplyButton',
      'button:has-text("Apply now")',
      'a:has-text("Apply now")',
      '.indeed-apply-button',
      'button:has-text("Apply on company site")'
    ]);

    if (!applyClicked) {
      await this.log(applicationId, 'no_apply_button', 'Could not find apply button', page);
      return { success: false, reason: 'no_apply_button' };
    }

    await this.log(applicationId, 'clicked_apply', 'Clicked apply button');
    await page.waitForTimeout(3000);

    // Handle popup or new tab
    const pages = page.context().pages();
    const applyPage = pages[pages.length - 1];

    // Multi-step form
    let step = 0;
    const maxSteps = 6;

    while (step < maxSteps) {
      step++;

      // Check CAPTCHA again
      const captcha2 = await this.checkCaptcha(applyPage);
      if (!captcha2.solved) {
        return { success: false, reason: 'captcha_unsolved' };
      }

      // Fill form
      await this.fillFormFields(applyPage, profile);
      await this.uploadResumeFile(applyPage, profile.resume_path);
      await this.humanDelay(1000, 2000);

      // Check for submit
      const submitBtn = await applyPage.$('button:has-text("Submit"), button:has-text("Submit your application")');
      if (submitBtn && await submitBtn.isVisible()) {
        await submitBtn.click();
        await page.waitForTimeout(3000);
        await this.log(applicationId, 'submitted', 'Application submitted', applyPage);
        return { success: true };
      }

      // Next step
      const nextBtn = await applyPage.$('button:has-text("Continue"), button:has-text("Next")');
      if (nextBtn && await nextBtn.isVisible()) {
        await nextBtn.click();
        await page.waitForTimeout(2000);
        continue;
      }

      break;
    }

    await this.log(applicationId, 'completed', 'Finished Indeed apply flow', applyPage);
    return { success: true };
  }
}

module.exports = IndeedStrategy;
