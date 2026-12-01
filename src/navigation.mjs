import { AuthenticationRequiredError, CliError, redirectedInstanceUrl } from './lib.mjs';

export async function navigateToTarget(page, target, timeout, redirectPolicy) {
  const response = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout });
  await page.waitForLoadState('networkidle', { timeout: Math.min(timeout, 5_000) }).catch(() => {});

  const finalUrl = new URL(page.url());
  if (finalUrl.origin !== target.origin) {
    if (redirectPolicy) {
      const redirected = await redirectedInstanceUrl(response, target, finalUrl);
      if (redirected) {
        if (!redirectPolicy.expectedUrl) {
          throw new CliError(
            `Protected URL redirects to ${redirected.href}. Confirm this is the application URL, then rerun login with --expected-redirect-url ${redirected.href}.`,
          );
        }
        if (redirected.href !== redirectPolicy.expectedUrl.href) {
          throw new CliError(
            `Protected URL redirects to ${redirected.href}; expected ${redirectPolicy.expectedUrl.href}.`,
          );
        }
        const verified = await navigateToTarget(page, redirected, timeout);
        return { response: verified.response, target: redirected };
      }
    }
    throw new AuthenticationRequiredError(
      `SSO login is required; navigation ended at ${finalUrl.href}. Run "headless-mfa login".`,
    );
  }
  if (!response || response.status() >= 400) {
    throw new AuthenticationRequiredError(
      `The protected site returned HTTP ${response?.status() ?? 'unknown'}. Run "headless-mfa login".`,
    );
  }
  return { response, target };
}
