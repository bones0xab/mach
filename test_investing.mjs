async function test() {
  try {
    const url = 'https://ec.forexprostools.com/?columns=exc_flags,exc_currency,exc_importance,exc_actual,exc_forecast,exc_previous&timeZone=55&lang=1';
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    });
    console.log(res.status);
    const html = await res.text();
    console.log(html.substring(0, 500));
  } catch (err) {
    console.error(err);
  }
}
test();
