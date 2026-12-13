// Funzione Netlify: /api/search?q=...  (legge gli annunci di Subito.it)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36";

function collect(o, out = []) {                       // cerca ricorsivamente gli annunci dentro il JSON della pagina
  if (Array.isArray(o)) o.forEach((x) => collect(x, out));
  else if (o && typeof o === "object") {
    if (o.subject && (o.urls || o.images)) out.push(o); else Object.values(o).forEach((x) => collect(x, out));
  }
  return out;
}
async function subito(q) {
  const r = await fetch(`https://www.subito.it/annunci-italia/vendita/usato/?q=${encodeURIComponent(q)}&order=datedesc`, { headers: { "user-agent": UA, "accept-language": "it-IT,it" } });
  if (!r.ok) throw new Error("Subito ha risposto " + r.status);
  const m = (await r.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("formato pagina non riconosciuto");
  const seen = new Set();
  return collect(JSON.parse(m[1])).filter((a) => !seen.has(a.urn || a.subject) && seen.add(a.urn || a.subject)).slice(0, 40).map((a) => {
    const f = (a.features || []).find((x) => x.uri === "/price");
    const price = parseInt(f && f.values && (f.values[0].key || f.values[0].value), 10) || 0;
    const t = Date.parse(String(a.dates && a.dates.display).replace(" ", "T"));
    return {
      id: String(a.urn || a.subject), title: a.subject, description: a.body || "", price, platform: "subito",
      city: (a.geo && ((a.geo.town && a.geo.town.value) || (a.geo.city && a.geo.city.value))) || "",
      url: a.urls && a.urls.default, minutesAgo: t ? Math.max(0, Math.round((Date.now() - t) / 60000)) : 30,
      photos: (a.images || []).map((i) => i.cdnBaseUrl ? i.cdnBaseUrl + "?rule=gallery-desktop-1x-auto" : i.scale && i.scale.length && i.scale[i.scale.length - 1].secureuri).filter(Boolean).slice(0, 4)
    };
  });
}

exports.handler = async (event) => {
  const q = ((event.queryStringParameters || {}).q || "").trim().toLowerCase().slice(0, 80);
  const h = { "content-type": "application/json", "cache-control": "public, max-age=300", "netlify-cdn-cache-control": "public, max-age=300, stale-while-revalidate=300" };
  if (!q) return { statusCode: 400, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: "ricerca vuota" }) };
  try { return { statusCode: 200, headers: h, body: JSON.stringify({ items: await subito(q) }) }; }
  catch (e) { return { statusCode: 502, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: String(e.message) }) }; }
};
