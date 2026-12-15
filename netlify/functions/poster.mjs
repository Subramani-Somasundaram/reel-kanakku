// Looks up a movie poster on OMDb without exposing the API key to browsers.
// GET /.netlify/functions/poster?t=<title>  ->  { "poster": "<url>" | null }
// Needs the OMDB_API_KEY environment variable set in Netlify.
export default async (req) => {
  const title = new URL(req.url).searchParams.get('t')?.trim();
  const key = process.env.OMDB_API_KEY;
  if (!key) return Response.json({ error: 'not_configured' }, { status: 503 });
  if (!title || title.length > 200) return Response.json({ poster: null }, { status: 400 });

  try {
    const res = await fetch(
      `https://www.omdbapi.com/?t=${encodeURIComponent(title)}&type=movie&apikey=${encodeURIComponent(key)}`
    );
    const data = await res.json();
    const poster = data?.Response === 'True' && data?.Poster && data.Poster !== 'N/A' ? data.Poster : null;
    return Response.json(
      { poster },
      // Posters rarely change: let the CDN answer repeat lookups for a day.
      { headers: { 'Cache-Control': 'public, max-age=86400', 'Netlify-CDN-Cache-Control': 'public, max-age=604800' } }
    );
  } catch {
    return Response.json({ poster: null }, { status: 502 });
  }
};
