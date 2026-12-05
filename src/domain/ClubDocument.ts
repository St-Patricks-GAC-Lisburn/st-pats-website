/** One entry in src/data/documents.json: a file in public/documents/, or a link to another website. */
export interface ClubDocumentRecord {
  title: string;
  /** Path under public/, e.g. /documents/smoke-and-vape-free-policy.pdf */
  file?: string;
  /** For documents kept on another website (e.g. the GAA). */
  url?: string;
  /** Only when the document states it, e.g. "May 2018". Never guessed. */
  dated?: string;
  note?: string;
}

export interface DocumentGroupRecord {
  title: string;
  intro?: string;
  documents: ClubDocumentRecord[];
}

export interface DocumentsRecord {
  asOf: string;
  groups: DocumentGroupRecord[];
}

const TYPES: Record<string, string> = { pdf: 'PDF', docx: 'Word', doc: 'Word', xlsx: 'Excel', pptx: 'PowerPoint' };

/** A club policy or form people can open or download. */
export class ClubDocument {
  constructor(
    public readonly record: ClubDocumentRecord,
    /** File size in bytes (files only), read at build time. */
    public readonly bytes: number | null = null,
  ) {}

  get href(): string {
    return this.record.file ?? this.record.url ?? '#';
  }

  get isFile(): boolean {
    return Boolean(this.record.file);
  }

  /** "PDF", "Word", or "Link" for another website. */
  get typeLabel(): string {
    if (!this.record.file) return 'Link';
    const ext = this.record.file.split('.').pop()!.toLowerCase();
    return TYPES[ext] ?? ext.toUpperCase();
  }

  /** "PDF, 1.5 MB" / "Word, 65 KB" / "Link". */
  get details(): string {
    if (!this.isFile || this.bytes === null) return this.typeLabel;
    const size = this.bytes >= 1_000_000 ? `${(this.bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(this.bytes / 1000))} KB`;
    return `${this.typeLabel}, ${size}`;
  }
}
