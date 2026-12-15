import { expect, test } from '@playwright/test';

test.describe('FinCore E2E Simulated Banking Journey', () => {
  test('renders simulated disclaimer and authenticates Alice through MFA', async ({ page }) => {
    await page.goto('http://localhost:3000');
    await expect(page.getByText(/EDUCATIONAL SIMULATED PLATFORM/i)).toBeVisible();

    await page.getByRole('button', { name: /Customer \(Alice\)/i }).click();
    await page.getByRole('button', { name: /Continue to MFA Verification/i }).click();
    await expect(page.getByLabel(/6-Digit Simulated MFA Code/i)).toBeVisible();
  });
});
