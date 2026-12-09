'use client';
import { useEffect, useState } from 'react';
import { storedUser, User } from './api';

// Mirrors the backend role matrix (src/common/permissions.ts). The backend remains the authority;
// this only decides what the UI shows. Server-issued `user.permissions` take precedence when present.
const viewer = ['logs:read', 'alerts:read', 'incidents:read', 'intel:read', 'analytics:read', 'assets:read'];
const analyst = [...viewer, 'logs:write', 'alerts:write', 'incidents:write', 'intel:write', 'ip:check', 'ai:analyze', 'reports:read'];
const manager = [...analyst, 'incidents:close', 'intel:delete', 'sources:read', 'audit:read', 'users:read'];
const admin = [...manager, 'users:write', 'sources:write'];
const matrix: Record<string, string[]> = { VIEWER: viewer, ANALYST: analyst, SOC_MANAGER: manager, ADMIN: admin };

export const permissionsOf = (u: User | null): string[] =>
  !u ? [] : Array.from(new Set([...(matrix[u.role] || []), ...(u.permissions || [])]));

export function usePermissions() {
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => setUser(storedUser()), []);
  const perms = permissionsOf(user);
  return { user, can: (p: string) => perms.includes(p) };
}
