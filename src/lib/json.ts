/** JSON response helper for the static API endpoints in src/pages/api. */
export function json(data: unknown): Response {
  return new Response(JSON.stringify(data, null, 2), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
