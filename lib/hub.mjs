export async function hub(get = fetch) {
  const url = "https://dev.primuslabs.xyz/";
  const meta = {
    name: "Dev Hub",
    kind: "hub",
    url,
    type: "Public assets only",
  };
  const options = {
    signal: AbortSignal.timeout(4800),
    redirect: "error",
    cache: "no-store",
  };
  let path = "Landing page";
  try {
    const page = await get(url, options);
    if (!page.ok) throw Error();
    const html = await page.text();
    const entry = html.match(
      /<script\b[^>]*\bsrc=["'](\/assets\/index[.\w-]+\.js)["']/i,
    );
    if (!entry || !/<title>\s*Primus Developer Hub\s*<\/title>/i.test(html))
      return { ...meta, state: "Review", path: "Page structure changed" };
    path = "Entry script";
    const js = await get(new URL(entry[1], url), {
      ...options,
      headers: { Range: "bytes=0-1023" },
    });
    try {
      if (!js.ok) throw Error();
      const valid =
        /javascript|ecmascript/i.test(js.headers.get("content-type") || "") &&
        (await sample(js.body));
      return {
        ...meta,
        state: valid ? "Pass" : "Review",
        path: valid ? "Page and entry script" : "Unexpected script response",
      };
    } finally {
      if (!js.bodyUsed) await js.body?.cancel();
    }
  } catch {
    return { ...meta, state: "Unknown", path: path + " unavailable" };
  }
}
async function sample(body) {
  const reader = body.getReader();
  try {
    return (await reader.read()).value?.length > 0;
  } finally {
    await reader.cancel();
  }
}
