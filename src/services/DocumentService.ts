import { ClubDocument, type DocumentsRecord } from '../domain/ClubDocument';

export interface DocumentGroup {
  title: string;
  intro?: string;
  documents: ClubDocument[];
}

/** Club policies and forms (src/data/documents.json), with file sizes from public/. */
export class DocumentService {
  constructor(
    private readonly record: DocumentsRecord,
    /** Size in bytes of a file under public/, or null if missing. */
    private readonly sizeOf: (path: string) => number | null,
  ) {}

  groups(): DocumentGroup[] {
    return this.record.groups.map((g) => ({
      title: g.title,
      intro: g.intro,
      documents: g.documents.map((d) => new ClubDocument(d, d.file ? this.sizeOf(d.file) : null)),
    }));
  }

  /** Files listed in documents.json that aren't in public/ (should be none). */
  missingFiles(): string[] {
    return this.record.groups.flatMap((g) => g.documents.filter((d) => d.file && this.sizeOf(d.file) === null).map((d) => d.file!));
  }
}
