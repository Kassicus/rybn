/** A request address has a length limit, so a long id list is asked in chunks of at most this many. */
const CHUNK = 100;

/** Asks `ask` for each chunk of the (de-duplicated) ids in parallel and joins the answers; any failure fails the read. */
export async function inChunks<T>(ids: string[], ask: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const wanted = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let i = 0; i < wanted.length; i += CHUNK) chunks.push(wanted.slice(i, i + CHUNK));
  return (await Promise.all(chunks.map(ask))).flat();
}
