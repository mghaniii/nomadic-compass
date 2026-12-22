/**
 * Verifies that the self-hosted FreeLLMAPI router is reachable and that the
 * unified key + model "auto" work end to end. Deliberately takes credentials
 * from argv (never reads .env.local) so it stays a standalone probe.
 *
 * Run: node scripts/verify-freellmapi.mjs <baseUrl> <apiKey>
 * Example: node scripts/verify-freellmapi.mjs http://1.2.3.4:3001/v1 freellmapi-abc123
 */
const [baseRaw, apiKey] = process.argv.slice(2);

if (!baseRaw || !apiKey) {
  console.error("Usage: node scripts/verify-freellmapi.mjs <baseUrl> <apiKey>");
  console.error(
    "Example: node scripts/verify-freellmapi.mjs http://1.2.3.4:3001/v1 freellmapi-abc123"
  );
  process.exit(1);
}

const base = baseRaw.trim().replace(/\/+$/, "");
const url = /(^|\/)v1$/.test(base)
  ? `${base}/chat/completions`
  : `${base}/v1/chat/completions`;

const startedAt = Date.now();
try {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "auto",
      messages: [{ role: "user", content: 'Balas dengan kata "ok" saja.' }],
      max_tokens: 16,
    }),
  });

  const body = await res.text();
  if (!res.ok) {
    console.error(`FAIL  HTTP ${res.status} ${res.statusText}\n${body}`);
    process.exit(1);
  }

  const parsed = JSON.parse(body);
  const content = parsed.choices?.[0]?.message?.content ?? "(empty)";
  console.log(`OK    HTTP ${res.status} in ${Date.now() - startedAt}ms`);
  console.log(`Routed via: ${res.headers.get("x-routed-via") ?? "(header tidak ada)"}`);
  console.log(`Model: ${parsed.model ?? "?"}`);
  console.log(`Reply: ${JSON.stringify(content)}`);
} catch (err) {
  console.error(`FAIL  ${err?.message ?? err}`);
  process.exit(1);
}
