import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import documents from '../../src/data/documents.json';
import { ClubDocument, type DocumentsRecord } from '../../src/domain/ClubDocument';
import { DocumentService } from '../../src/services/DocumentService';

const sizeOf = (path: string) => (existsSync(`public${path}`) ? statSync(`public${path}`).size : null);
const service = new DocumentService(documents as DocumentsRecord, sizeOf);

describe('club documents', () => {
  it('every listed file is in public/documents', () => {
    expect(service.missingFiles()).toEqual([]);
  });

  it('shows type and size, or "Link" for other websites', () => {
    expect(new ClubDocument({ title: 'x', file: '/documents/a.pdf' }, 1_584_174).details).toBe('PDF, 1.6 MB');
    expect(new ClubDocument({ title: 'x', file: '/documents/a.docx' }, 66_108).details).toBe('Word, 66 KB');
    expect(new ClubDocument({ title: 'x', url: 'https://www.gaa.ie/' }).details).toBe('Link');
  });

  it('every document is either a file or a link', () => {
    for (const g of service.groups()) for (const d of g.documents) expect(d.href, d.record.title).not.toBe('#');
  });
});
