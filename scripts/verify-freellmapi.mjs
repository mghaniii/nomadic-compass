/**
 * Verifies that the self-hosted FreeLLMAPI router is reachable, that the
 * unified key works, and — most importantly — HOW FAST each model answers.
 * Takes credentials from argv (never reads .env.local) so it stays a
 * standalone probe.
 *
 * Run: node scripts/verify-freellmapi.mjs <baseUrl> <apiKey> [model]
 * Examples:
 *   node scripts/verify-freellmapi.mjs https://host/v1 freellmapi-abc123            # model 'auto'
 *   node scripts/verify-freellmapi.mjs https://host/v1 freellmapi-abc123 auto:fast
 *   node scripts/verify-freellmapi.mjs https://host/v1 freellmapi-abc123 "google/gemini-2.0-flash"
 *
 * The `X-Routed-Via` response header names the upstream that actually served
 * the request, so you can tell routing strategies from concrete models apart.
 */
const [baseRaw, apiKey, modelArg] = process.argv.slice(2);

if (!baseRaw || !apiKey) {
  console.error("Usage: node scripts/verify-freellmapi.mjs <baseUrl> <apiKey> [model]");
  console.error(
    "Example: node scripts/verify-freellmapi.mjs https://ghani-freellmapi.example/v1 freellmapi-abc123 auto:fast"
  );
  process.exit(1);
}

const base = baseRaw.trim().replace(/\/+$/, "");
const url = /(^|\/)v1$/.test(base)
  ? `${base}/chat/completions`
  : `${base}/v1/chat/completions`;
const model = modelArg || "auto";

const startedAt = Date.now();
try {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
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
  console.log(`Model requested: ${model}`);
  console.log(`Routed via: ${res.headers.get("x-routed-via") ?? "(header tidak ada)"}`);
  console.log(`Reply: ${JSON.stringify(content)}`);
} catch (err) {
  console.error(`FAIL  ${err?.message ?? err}`);
  process.exit(1);
}
