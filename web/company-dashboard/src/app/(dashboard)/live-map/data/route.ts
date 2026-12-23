// FR-CMP-06: the live map's refresh. Fetched with the session's token on the server, so the
// token never reaches the browser; the page asks for it every few seconds.
import { getLive } from '../../../../lib/live';

export async function GET() {
  const live = await getLive();
  if (!live.ok)
    return Response.json(
      { error: live.error.message },
      { status: live.error.status, headers: { 'Cache-Control': 'no-store' } },
    );
  return Response.json(live.data, { headers: { 'Cache-Control': 'no-store' } });
}
