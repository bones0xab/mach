// Test MarketPulse economic calendar tools page and OANDA Labs API
// Also test the 'economic calendar' tools page
const sources = [
  // MarketPulse's embedded calendar tool
  { url: 'https://www.marketpulse.com/tools/economic-calendar/', label: 'MarketPulse calendar tool' },
  // OANDA Labs API (mentioned in MarketPulse page)  
  { url: 'https://labs-api.oanda.com/v1/calander?period=week', label: 'OANDA Labs calendar' },
  { url: 'https://labs-api.oanda.com/v1/calendar?period=week', label: 'OANDA Labs calendar2' },
  { url: 'https://labs-api.oanda.com/v2/calendar?start=2026-07-20&end=2026-07-26', label: 'OANDA Labs v2' },
  { url: 'https://labs-api.oanda.com/v1/calendar?period=2026-07-20', label: 'OANDA Labs period' },
  // OANDA Labs GraphQL
  { url: 'https://labs-api.oanda.com/graphql', label: 'OANDA GraphQL' },
];

for (const s of sources) {
  try {
    const r = await fetch(s.url, {
      method: s.url.includes('graphql') ? 'POST' : 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'Accept': 'application/json,text/html,*/*',
        'Referer': 'https://www.marketpulse.com/',
        ...(s.url.includes('graphql') ? { 'Content-Type': 'application/json' } : {}),
      },
      body: s.url.includes('graphql') ? JSON.stringify({ query: '{ __schema { types { name } } }' }) : undefined,
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    });
    const t = await r.text();
    const isJson = t.trim().startsWith('{') || t.trim().startsWith('[');
    console.log(s.label, '->', r.status, `len=${t.length}`, isJson ? '✓ JSON' : '', t.substring(0, 200).replace(/\s+/g, ' '));
  } catch(e) {
    console.log(s.label, '-> ERR:', e.message.substring(0, 60));
  }
}
