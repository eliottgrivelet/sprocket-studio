// /api/printables/*: Printables' public GraphQL API (no account needed). Only these
// fixed queries are sent (no passthrough); user text goes in GraphQL variables.
import { json, limited, fetchFollow, readCapped, streamFile, cached, searchParams } from '../../_lib.js';

const API = 'https://api.printables.com/graphql/';
const FILE_HOST = 'files.printables.com';
const Q_SEARCH = 'query S($q: String!, $limit: Int, $offset: Int) { searchPrints2(query: $q, limit: $limit, offset: $offset) { totalCount items { id name slug likesCount image { filePath } user { publicUsername } license { name } } } }';
const Q_MODEL = 'query M($id: ID!) { print(id: $id) { id name slug image { filePath } user { publicUsername } license { name } stls { id name fileSize } } }';
const Q_LINK = 'mutation D($id: ID!, $printId: ID!) { getDownloadLink(id: $id, printId: $printId, fileType: stl, source: model_detail) { ok output { link } } }';

async function gql(query, variables) {
  const { res } = await fetchFollow(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  if (res.status !== 200) throw Object.assign(new Error(`Printables returned HTTP ${res.status}.`), { status: 502 });
  return readCapped(res);
}
const ok = (buf) => new Response(buf, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } });

export async function onRequest(context) {
  const { request, params } = context;
  if (request.method !== 'GET') return json(405, { error: 'Method not allowed' });
  const sub = (params.path || []).join('/');
  if (sub === 'status') return json(200, { configured: true });
  let m;
  try {
    if (sub === 'search') {
      const { term, page } = searchParams(context);
      if (!term) return json(400, { error: 'Type something to search for.' });
      return (await limited(context, 'pr')) || await cached(context, 600, async () => ok(await gql(Q_SEARCH, { q: term, limit: 24, offset: 24 * (page - 1) })));
    }
    if ((m = /^model\/(\d{1,12})$/.exec(sub))) {
      return (await limited(context, 'pr')) || await cached(context, 600, async () => ok(await gql(Q_MODEL, { id: m[1] })));
    }
    if ((m = /^file\/(\d{1,12})\/(\d{1,12})$/.exec(sub))) {
      const block = await limited(context, 'pr-file'); if (block) return block;
      const link = JSON.parse(new TextDecoder().decode(await gql(Q_LINK, { id: m[2], printId: m[1] })))?.data?.getDownloadLink?.output?.link;
      if (!link) return json(502, { error: "Printables didn't give a download link for that file." });
      const u = new URL(link);
      if (u.protocol !== 'https:' || u.host !== FILE_HOST) return json(502, { error: 'Unexpected download location.' });
      const { res, url } = await fetchFollow(link, {}, { allowHost: (h) => h === FILE_HOST });
      if (res.status !== 200) return json(502, { error: `Download failed (HTTP ${res.status}).` });
      return streamFile(res, url);
    }
    return json(404, { error: 'Unknown endpoint' });
  } catch (e) {
    return json(e.status || 502, { error: e.message || 'Printables request failed.' });
  }
}
