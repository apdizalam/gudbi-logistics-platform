// FR-CMP-07: the CSV export, fetched with the session's token on the server and passed to the
// browser as a download. The token never reaches the browser.
import { downloadReport } from '../../../../lib/operations';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  if (!DATE.test(from) || !DATE.test(to))
    return new Response('Choose a start and end date.', { status: 400 });
  const file = await downloadReport(from, to);
  if (!file.ok) return new Response(file.error.message, { status: file.error.status });
  return new Response(file.data.text, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${file.data.filename.replace(/[^\w.-]/g, '')}"`,
      'Cache-Control': 'no-store',
    },
  });
}
