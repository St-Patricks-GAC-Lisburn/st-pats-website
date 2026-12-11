import type { APIRequestContext } from '@playwright/test';

/**
 * The local Supabase mail viewer (Mailpit), where sign-in emails land during tests instead of
 * a real inbox. Its address comes from `npx supabase status` (see playwright.auth.config.ts).
 */
export class Mailbox {
  /** Emails already read, so each read waits for a new one (a sign-in link works once). */
  private readonly seen = new Set<string>();

  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl = process.env.MAILPIT_URL ?? 'http://127.0.0.1:56424',
  ) {}

  async clear(): Promise<void> {
    await this.request.delete(`${this.baseUrl}/api/v1/messages`);
  }

  /** Removes every email to `to`, so the next one read is new. */
  async deleteTo(to: string): Promise<void> {
    await this.request.delete(`${this.baseUrl}/api/v1/search`, { params: { query: `to:"${to}"` } });
  }

  /** The newest email to `to` not read before, waiting up to `timeoutMs` for it to arrive. */
  async latestTo(to: string, timeoutMs = 15_000): Promise<{ subject: string; text: string; html: string }> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const res = await this.request.get(`${this.baseUrl}/api/v1/search`, { params: { query: `to:"${to}"`, limit: '5' } });
      const { messages } = (await res.json()) as { messages: { ID: string; Subject: string }[] };
      const fresh = messages?.find((m) => !this.seen.has(m.ID));
      if (fresh) {
        this.seen.add(fresh.ID);
        const msg = await (await this.request.get(`${this.baseUrl}/api/v1/message/${fresh.ID}`)).json();
        return { subject: msg.Subject as string, text: msg.Text as string, html: msg.HTML as string };
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`No email to ${to} within ${timeoutMs}ms`);
  }

  /** The sign-in link from the next new email to `to`. */
  async signInLink(to: string): Promise<string> {
    return this.linkIn(await this.latestTo(to));
  }

  /** The 6-digit code in a sign-in email already read. */
  codeIn(mail: { text: string; html: string }): string {
    // The code stands on its own; digits inside the link's token don't count.
    const match = /(?:^|>|\s)(\d{6})(?:<|\s|$)/m.exec(mail.html) ?? /(?:^|\s)(\d{6})(?:\s|$)/m.exec(mail.text);
    if (!match) throw new Error('No 6-digit code in the email');
    return match[1]!;
  }

  /** The sign-in link in an email already read. */
  linkIn(mail: { html: string; text: string }): string {
    const match = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec(mail.html) ?? /(https?:\/\/\S*\/auth\/v1\/verify\S*)/.exec(mail.text);
    if (!match) throw new Error('No sign-in link in the email');
    return match[1]!.replace(/&amp;/g, '&');
  }
}
