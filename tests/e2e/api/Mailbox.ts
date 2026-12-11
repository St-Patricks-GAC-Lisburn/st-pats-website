import type { APIRequestContext } from '@playwright/test';

/**
 * The local Supabase mail viewer (Mailpit), where sign-in emails land during tests instead of
 * a real inbox. Its address comes from `npx supabase status` (see playwright.auth.config.ts).
 */
export class Mailbox {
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

  /** The newest email to `to`, waiting up to `timeoutMs` for it to arrive. */
  async latestTo(to: string, timeoutMs = 15_000): Promise<{ subject: string; text: string; html: string }> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const res = await this.request.get(`${this.baseUrl}/api/v1/search`, { params: { query: `to:"${to}"`, limit: '1' } });
      const { messages } = (await res.json()) as { messages: { ID: string; Subject: string }[] };
      if (messages?.length) {
        const msg = await (await this.request.get(`${this.baseUrl}/api/v1/message/${messages[0]!.ID}`)).json();
        return { subject: msg.Subject as string, text: msg.Text as string, html: msg.HTML as string };
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`No email to ${to} within ${timeoutMs}ms`);
  }

  /** The sign-in link from the newest email to `to`. */
  async signInLink(to: string): Promise<string> {
    const { html, text } = await this.latestTo(to);
    const match = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec(html) ?? /(https?:\/\/\S*\/auth\/v1\/verify\S*)/.exec(text);
    if (!match) throw new Error(`No sign-in link in the email to ${to}`);
    return match[1]!.replace(/&amp;/g, '&');
  }
}
