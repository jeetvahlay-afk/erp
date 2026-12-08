const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolvePublicAppBaseUrl,
  resolvePreJoiningUrl,
  resolveAgreementSigningUrl,
} = require('../src/utils/publicUrl');

const mockReq = (headers = {}, protocol = 'http') => ({
  protocol,
  get(name) {
    const key = String(name || '').toLowerCase();
    return headers[key];
  },
});

test('resolvePublicAppBaseUrl uses forwarded HTTPS production host even if APP_BASE_URL is stale localhost', () => {
  const prevAppBase = process.env.APP_BASE_URL;
  const prevPortal = process.env.ASSESSMENT_PORTAL_URL;
  process.env.APP_BASE_URL = 'http://localhost:5173';
  process.env.ASSESSMENT_PORTAL_URL = 'http://localhost:5174';

  try {
    const req = mockReq({
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'erp.antideploy.app',
      host: '127.0.0.1:5173',
    });

    assert.equal(resolvePublicAppBaseUrl(req), 'https://erp.antideploy.app');
    assert.equal(
      resolvePreJoiningUrl(req, 'cand123'),
      'https://erp.antideploy.app/pre-joining/cand123'
    );
    assert.equal(
      resolveAgreementSigningUrl(req, 'ag456'),
      'https://erp.antideploy.app/candidate-agreement/ag456'
    );
  } finally {
    if (prevAppBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevAppBase;
    if (prevPortal === undefined) delete process.env.ASSESSMENT_PORTAL_URL;
    else process.env.ASSESSMENT_PORTAL_URL = prevPortal;
  }
});

test('resolvePublicAppBaseUrl honors non-local APP_BASE_URL and split ASSESSMENT_PORTAL_URL', () => {
  const prevAppBase = process.env.APP_BASE_URL;
  const prevPortal = process.env.ASSESSMENT_PORTAL_URL;
  process.env.APP_BASE_URL = 'https://erp.vahlay.com:443/';
  process.env.ASSESSMENT_PORTAL_URL = 'https://assess.vahlay.com/assessment/';

  try {
    const req = mockReq({
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'erp.vahlay.com',
    });

    assert.equal(resolvePublicAppBaseUrl(req), 'https://erp.vahlay.com');
    assert.equal(
      resolvePreJoiningUrl(req, 'cand999'),
      'https://assess.vahlay.com/pre-joining/cand999'
    );
    assert.equal(
      resolveAgreementSigningUrl(req, 'ag999'),
      'https://erp.vahlay.com/candidate-agreement/ag999'
    );
  } finally {
    if (prevAppBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevAppBase;
    if (prevPortal === undefined) delete process.env.ASSESSMENT_PORTAL_URL;
    else process.env.ASSESSMENT_PORTAL_URL = prevPortal;
  }
});

test('resolvePublicAppBaseUrl prefers browser Origin over proxied internal host during dev', () => {
  const prevAppBase = process.env.APP_BASE_URL;
  delete process.env.APP_BASE_URL;

  try {
    const req = mockReq({
      origin: 'http://localhost:5173',
      host: 'localhost:5000',
    });

    assert.equal(resolvePublicAppBaseUrl(req), 'http://localhost:5173');
    assert.equal(
      resolvePreJoiningUrl(req, 'cand123'),
      'http://localhost:5173/pre-joining/cand123'
    );
  } finally {
    if (prevAppBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevAppBase;
  }
});
