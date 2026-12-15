export default async function handler(req, res) {
  const targetUrl = process.env.RENDER_HEALTH_URL;
  const method = (process.env.KEEP_ALIVE_METHOD || 'GET').toUpperCase();
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }

  if (!targetUrl) {
    return res.status(500).json({ ok: false, error: 'RENDER_HEALTH_URL is not configured' });
  }

  const startedAt = Date.now();
  try {
    const response = await fetch(targetUrl, {
      method,
      headers: {
        'User-Agent': 'vahlay-keep-alive-worker/1.0',
      },
    });

    const elapsedMs = Date.now() - startedAt;
    const text = await response.text().catch(() => '');

    return res.status(200).json({
      ok: response.ok,
      status: response.status,
      method,
      targetUrl,
      elapsedMs,
      checkedAt: new Date().toISOString(),
      preview: text.slice(0, 200),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      method,
      targetUrl,
      elapsedMs: Date.now() - startedAt,
      error: err?.message || 'Fetch failed',
      checkedAt: new Date().toISOString(),
    });
  }
}
