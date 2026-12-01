import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthenticationRequiredError, CliError } from '../src/lib.mjs';
import { navigateToTarget } from '../src/navigation.mjs';

function redirectingPage(target, redirectLocation, finalUrl, secondFinalUrl = finalUrl) {
  const firstResponse = {
    status: () => 302,
    headers: () => ({ location: redirectLocation }),
  };
  const firstRequest = {
    url: () => target.href,
    redirectedFrom: () => null,
    response: async () => firstResponse,
  };
  const requests = [];
  let currentUrl = finalUrl;
  return {
    requests,
    async goto(url) {
      requests.push(url);
      if (requests.length > 1) currentUrl = secondFinalUrl;
      return {
        request: () => ({ redirectedFrom: () => firstRequest }),
        status: () => 200,
      };
    },
    url: () => currentUrl,
    waitForLoadState: async () => {},
  };
}

test('login verifies a redirected instance with a second navigation', async () => {
  const target = new URL('https://old.example.com/navpage.do');
  const redirected = 'https://new.example.com/navpage.do';
  const page = redirectingPage(target, `${redirected}#home`, 'https://new.example.com/now/nav/ui/home');

  const verified = await navigateToTarget(page, target, 10_000, {
    expectedUrl: new URL(redirected),
  });
  assert.equal(verified.target.href, redirected);
  assert.deepEqual(page.requests, [target.href, redirected]);
});

test('login does not accept a redirect to an SSO login path', async () => {
  const target = new URL('https://old.example.com/navpage.do');
  const page = redirectingPage(
    target,
    'https://sso.example.com/login',
    'https://sso.example.com/login',
  );

  await assert.rejects(
    navigateToTarget(page, target, 10_000, {
      expectedUrl: new URL('https://new.example.com/navpage.do'),
    }),
    AuthenticationRequiredError,
  );
  assert.deepEqual(page.requests, [target.href]);
});

test('login rejects a same-path SSO redirect without a confirmed destination', async () => {
  const target = new URL('https://old.example.com/');
  const page = redirectingPage(
    target,
    'https://sso.example.com/',
    'https://sso.example.com/login',
  );

  await assert.rejects(
    navigateToTarget(page, target, 10_000, {}),
    (error) => error instanceof CliError && /--expected-redirect-url/.test(error.message),
  );
  assert.deepEqual(page.requests, [target.href]);
});

test('login rejects a same-path SSO redirect that differs from the confirmed application', async () => {
  const target = new URL('https://old.example.com/');
  const page = redirectingPage(
    target,
    'https://sso.example.com/',
    'https://sso.example.com/login',
  );

  await assert.rejects(
    navigateToTarget(page, target, 10_000, {
      expectedUrl: new URL('https://new.example.com/'),
    }),
    (error) => error instanceof CliError && /expected https:\/\/new\.example\.com\//.test(error.message),
  );
  assert.deepEqual(page.requests, [target.href]);
});

test('login rejects a redirected instance that fails its second verification', async () => {
  const target = new URL('https://old.example.com/navpage.do');
  const redirected = 'https://new.example.com/navpage.do';
  const page = redirectingPage(
    target,
    redirected,
    'https://new.example.com/now/nav/ui/home',
    'https://sso.example.com/login',
  );

  await assert.rejects(
    navigateToTarget(page, target, 10_000, { expectedUrl: new URL(redirected) }),
    AuthenticationRequiredError,
  );
  assert.deepEqual(page.requests, [target.href, redirected]);
});

test('non-login commands retain the requested origin', async () => {
  const target = new URL('https://old.example.com/navpage.do');
  const page = redirectingPage(
    target,
    'https://new.example.com/navpage.do',
    'https://new.example.com/now/nav/ui/home',
  );

  await assert.rejects(navigateToTarget(page, target, 10_000), AuthenticationRequiredError);
  assert.deepEqual(page.requests, [target.href]);
});
