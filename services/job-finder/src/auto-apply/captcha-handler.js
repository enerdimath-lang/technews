/**
 * CAPTCHA detection and handling
 * When a CAPTCHA is detected, pauses automation and notifies the user
 */

const captchaSelectors = [
  'iframe[src*="recaptcha"]',
  'iframe[src*="captcha"]',
  'iframe[src*="hcaptcha"]',
  '#captcha',
  '.g-recaptcha',
  '.h-captcha',
  '[class*="captcha"]',
  '[id*="captcha"]'
];

const captchaTexts = [
  'verify you are human',
  'i am not a robot',
  'prove you\'re not a robot',
  'security check',
  'complete the captcha'
];

async function detectCaptcha(page) {
  try {
    // Check for CAPTCHA elements
    for (const selector of captchaSelectors) {
      const element = await page.$(selector);
      if (element && await element.isVisible()) {
        return { detected: true, type: 'element', selector };
      }
    }

    // Check page text for CAPTCHA indicators
    const bodyText = await page.textContent('body').catch(() => '');
    const lowerText = bodyText.toLowerCase();
    for (const text of captchaTexts) {
      if (lowerText.includes(text)) {
        return { detected: true, type: 'text', indicator: text };
      }
    }

    return { detected: false };
  } catch (error) {
    return { detected: false };
  }
}

async function handleCaptcha(page, timeout = 120000) {
  const result = await detectCaptcha(page);

  if (!result.detected) return { solved: true, skipped: false };

  console.log('[CAPTCHA] Detected! Waiting for manual intervention...');
  console.log('[CAPTCHA] Please solve the CAPTCHA in the browser window');

  // Wait for CAPTCHA to be solved (check every 3 seconds)
  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    await page.waitForTimeout(3000);
    const check = await detectCaptcha(page);
    if (!check.detected) {
      console.log('[CAPTCHA] Solved! Resuming automation...');
      return { solved: true, skipped: false };
    }
  }

  console.log('[CAPTCHA] Timeout waiting for manual solve. Skipping...');
  return { solved: false, skipped: true };
}

module.exports = { detectCaptcha, handleCaptcha };
