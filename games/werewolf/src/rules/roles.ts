import type { Role, ShootingRole, Team } from './types';

export function isWolf(role: Role): role is 'wolf' | 'wolf-king' {
  return role === 'wolf' || role === 'wolf-king';
}

export function teamOf(role: Role): Team {
  return isWolf(role) ? 'wolf' : 'good';
}

export function canShootOnDeath(role: Role): role is ShootingRole {
  return role === 'hunter' || role === 'wolf-king';
}
