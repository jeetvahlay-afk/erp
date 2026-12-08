import { describe, expect, it } from 'vitest';
import {
  getAssessmentPortalUrl,
  getCandidatePortalRedirectUrl,
  getPreJoiningPortalUrl,
  resolveAssessmentPortalTarget,
} from '../portalUrls';

describe('portalUrls', () => {
  it('resolves same-origin production assessment and pre-joining URLs without ports', () => {
    const prodLocation = {
      origin: 'https://erp.antideploy.app',
      protocol: 'https:',
      hostname: 'erp.antideploy.app',
    };

    expect(
      getAssessmentPortalUrl('/register', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: '',
      })
    ).toBe('https://erp.antideploy.app/assessment/register');

    expect(
      getPreJoiningPortalUrl('cand123', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: '',
      })
    ).toBe('https://erp.antideploy.app/pre-joining/cand123');
  });

  it('ignores stale localhost or :5174 build-time VITE_ASSESSMENT_PORTAL_URL in production', () => {
    const prodLocation = {
      origin: 'https://erp.antideploy.app',
      protocol: 'https:',
      hostname: 'erp.antideploy.app',
    };

    expect(
      getAssessmentPortalUrl('/register', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: 'http://localhost:5174',
      })
    ).toBe('https://erp.antideploy.app/assessment/register');

    expect(
      getPreJoiningPortalUrl('cand123', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: 'http://127.0.0.1:5174',
      })
    ).toBe('https://erp.antideploy.app/pre-joining/cand123');
  });

  it('uses dedicated production portal origin when a non-local VITE_ASSESSMENT_PORTAL_URL is configured', () => {
    const prodLocation = {
      origin: 'https://erp.vahlay.com',
      protocol: 'https:',
      hostname: 'erp.vahlay.com',
    };

    expect(
      getAssessmentPortalUrl('/register', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: 'https://assess.vahlay.com',
      })
    ).toBe('https://assess.vahlay.com/register');

    expect(
      getPreJoiningPortalUrl('cand123', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: 'https://assess.vahlay.com',
      })
    ).toBe('https://assess.vahlay.com/pre-joining/cand123');
  });

  it('avoids doubling /assessment when VITE_ASSESSMENT_PORTAL_URL includes /assessment', () => {
    const prodLocation = {
      origin: 'https://erp.antideploy.app',
      protocol: 'https:',
      hostname: 'erp.antideploy.app',
    };

    expect(
      getAssessmentPortalUrl('/register', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: 'https://erp.antideploy.app/assessment',
      })
    ).toBe('https://erp.antideploy.app/assessment/register');

    expect(
      getPreJoiningPortalUrl('cand123', {
        location: prodLocation,
        isDev: false,
        configuredPortalUrl: 'https://erp.antideploy.app/assessment',
      })
    ).toBe('https://erp.antideploy.app/pre-joining/cand123');
  });

  it('uses same-origin /assessment on localhost when built for single-server production', () => {
    const localBuilt = {
      origin: 'http://localhost:5173',
      protocol: 'http:',
      hostname: 'localhost',
    };

    const target = resolveAssessmentPortalTarget({
      location: localBuilt,
      isDev: false,
      configuredPortalUrl: 'http://localhost:5174',
    });

    expect(target.origin).toBe('http://localhost:5173');
    expect(target.assessmentBasePath).toBe('/assessment');
    expect(
      getAssessmentPortalUrl('/register', { location: localBuilt, isDev: false })
    ).toBe('http://localhost:5173/assessment/register');
  });

  it('routes to dev assessment port in Vite dev mode on localhost and prevents redirect loops', () => {
    const devLocation = {
      origin: 'http://localhost:5173',
      protocol: 'http:',
      hostname: 'localhost',
    };

    expect(
      getAssessmentPortalUrl('/register', {
        location: devLocation,
        isDev: true,
        configuredPortalUrl: '',
      })
    ).toBe('http://localhost:5174/register');

    expect(
      getPreJoiningPortalUrl('cand123', {
        location: devLocation,
        isDev: true,
        configuredPortalUrl: '',
      })
    ).toBe('http://localhost:5174/pre-joining/cand123');

    const prodLocation = {
      origin: 'https://erp.antideploy.app',
      protocol: 'https:',
      hostname: 'erp.antideploy.app',
    };

    // Visiting /assessment redirects to /assessment/register; hitting /pre-joining/cand123 does not self-loop
    expect(
      getCandidatePortalRedirectUrl('/assessment', '', {
        location: prodLocation,
        isDev: false,
      })
    ).toEqual({
      targetUrl: 'https://erp.antideploy.app/assessment/register',
      shouldRedirect: true,
    });

    expect(
      getCandidatePortalRedirectUrl('/pre-joining/cand123', '', {
        location: prodLocation,
        isDev: false,
      })
    ).toEqual({
      targetUrl: 'https://erp.antideploy.app/pre-joining/cand123',
      shouldRedirect: false,
    });
  });
});
