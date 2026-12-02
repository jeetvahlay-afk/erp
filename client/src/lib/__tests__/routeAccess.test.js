import { describe, expect, it } from 'vitest';
import { canAccessRoute, firstAssignedRoute, isAdministrator } from '../routeAccess';

describe('route access', () => {
  it('keeps administrator recovery access independent of route assignments and lands everyone on employee dashboard', () => {
    const admin = { role: 'Admin', allowedRoutes: [] };
    expect(isAdministrator(admin)).toBe(true);
    expect(canAccessRoute(admin, '/configurations')).toBe(true);
    expect(firstAssignedRoute(admin)).toBe('/dashboard/employee');
  });

  it('requires explicit route assignment for non-administrators while defaulting home to employee dashboard', () => {
    const employee = { role: 'user', allowedRoutes: ['/attendance'] };
    expect(canAccessRoute(employee, '/attendance')).toBe(true);
    expect(canAccessRoute(employee, '/leaves')).toBe(false);
    expect(canAccessRoute(employee, '/dashboard/employee')).toBe(true);
    expect(firstAssignedRoute(employee)).toBe('/dashboard/employee');
  });

  it('maps detail URLs to their assigned parent route', () => {
    const hr = { role: 'hr', allowedRoutes: ['/manage-employee', '/manage-attendance'] };
    expect(canAccessRoute(hr, '/employee/507f1f77bcf86cd799439011')).toBe(true);
    expect(canAccessRoute(hr, '/admin/attendance/507f1f77bcf86cd799439011')).toBe(true);
    expect(canAccessRoute(hr, '/interview/507f1f77bcf86cd799439011')).toBe(false);
  });

  it('uses sidebar module assignments for task sub-pages', () => {
    const employee = { role: 'user', allowedRoutes: ['/tasks'] };
    expect(canAccessRoute(employee, '/tasks/kanban')).toBe(true);
    expect(canAccessRoute(employee, '/tasks/pending')).toBe(true);
  });

  it('lets assigned CRM staff open their customer workspace without granting access to other routes', () => {
    const salesUser = { role: 'user', allowedRoutes: ['/crm'] };
    expect(canAccessRoute(salesUser, '/crm')).toBe(true);
    expect(canAccessRoute(salesUser, '/crm/opportunity')).toBe(true);
    expect(canAccessRoute({ role: 'user', allowedRoutes: [] }, '/crm')).toBe(false);
  });

  it('lands users without extra assigned routes on the employee dashboard by default', () => {
    expect(firstAssignedRoute({ role: 'user', allowedRoutes: [] })).toBe('/dashboard/employee');
    expect(canAccessRoute({ role: 'user', allowedRoutes: [] }, '/dashboard/employee')).toBe(true);
  });

  it('allows appearance and theme settings for all users while restricting system configurations', () => {
    const employee = { role: 'user', allowedRoutes: ['/dashboard/employee', '/attendance'] };
    expect(canAccessRoute(employee, '/settings/appearance')).toBe(true);
    expect(canAccessRoute(employee, '/configurations')).toBe(false);
    expect(canAccessRoute({ role: 'admin' }, '/configurations')).toBe(true);
  });
});
