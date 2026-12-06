import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import data from '../../src/data/wellbeing.json';
import { wellbeingLinks, type WellbeingRecord } from '../../src/domain/Wellbeing';

const w: WellbeingRecord = data;

describe('wellbeing page data', () => {
  it('has no personal phone numbers or personal email addresses', () => {
    const text = JSON.stringify(data);
    expect(text).not.toMatch(/(\+44|\b0)7\d{3}\s?\d{3}\s?\d{3}/);
    const emails = text.match(/[\w.+-]+@[\w.-]+/g) ?? [];
    expect(emails.filter((e) => !e.endsWith('.antrim@gaa.ie'))).toEqual([]);
  });

  it('links only to full web addresses', () => {
    for (const l of wellbeingLinks(w)) expect(l.url, l.title).toMatch(/^https?:\/\/[^\s]+$/);
  });

  it('has the cardiac screening form and safeguarding statement files', () => {
    expect(existsSync(path.join('public', w.cardiac.form.file))).toBe(true);
    expect(existsSync(path.join('public', w.safeguarding.statementFile))).toBe(true);
  });
});
