import { describe, expect, it } from 'vitest';
import { CommitteeService } from '../../src/services/CommitteeService';
import committee from '../../src/data/committee.json';
import type { CommitteeRecord } from '../../src/domain/Committee';

const service = new CommitteeService(committee as CommitteeRecord);

describe('CommitteeService', () => {
  it('shows vacant and unconfirmed posts clearly', () => {
    const officers = service.groups()[0].roles;
    expect(officers.find((r) => r.role === 'Registrar')!.holder).toBe('Vacant');
    expect(officers.find((r) => r.role === 'Cultural Officer')!.holder).toBe('To be confirmed');
    expect(officers.find((r) => r.role === "Children's Officer")!.holder).toBe('Roisin McGarry');
    expect(officers.find((r) => r.role === 'Chairman')!.holder).toBe('Tony Ewing');
  });

  it('lists the posts still to fill', () => {
    expect(service.openPosts()).toEqual(['Registrar', 'Cultural Officer']);
  });

  it('never holds contact details', () => {
    const text = JSON.stringify(committee);
    expect(text).not.toMatch(/@|\b0\d{9,10}\b|\+44/);
  });

  it('labels when the list was checked', () => {
    expect(service.asOfLabel).toBe('December 2026');
  });
});
