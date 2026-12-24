const { takeScreenshot, randomDelay } = require('../browser');
const { fillForm } = require('../form-filler');
const { uploadResume } = require('../resume-uploader');
const { handleCaptcha } = require('../captcha-handler');
const db = require('../../db');

class BaseStrategy {
  constructor(name) {
    this.name = name;
  }

  async apply(page, job, profile, applicationId) {
    throw new Error(`Strategy ${this.name} must implement apply()`);
  }

  async log(applicationId, step, message = '', page = null) {
    let screenshotPath = '';
    if (page) {
      try {
        screenshotPath = await takeScreenshot(page, `${this.name}_${step}`);
      } catch (e) { /* screenshot failed, continue */ }
    }
    await db.addLog(applicationId, step, message, screenshotPath);
    console.log(`[${this.name}] ${step}: ${message}`);
  }

  async navigateTo(page, url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000 + Math.random() * 2000);
  }

  async fillFormFields(page, profile) {
    return fillForm(page, profile);
  }

  async uploadResumeFile(page, resumePath) {
    return uploadResume(page, resumePath);
  }

  async checkCaptcha(page) {
    return handleCaptcha(page);
  }

  async clickButton(page, selectors) {
    for (const selector of selectors) {
      try {
        const btn = await page.$(selector);
        if (btn && await btn.isVisible()) {
          await btn.click();
          await page.waitForTimeout(1000 + Math.random() * 2000);
          return true;
        }
      } catch (e) { continue; }
    }
    return false;
  }

  async humanDelay(min = 1000, max = 3000) {
    await new Promise(r => setTimeout(r, min + Math.random() * (max - min)));
  }
}

module.exports = BaseStrategy;
