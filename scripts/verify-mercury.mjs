/**
 * Tes koneksi "halo" ke Mercury (OpenAI-compatible) memakai env yang sama
 * dengan XKiroAdapter: XKIRO_BASE_URL, XKIRO_API_KEY, XKIRO_TEXT_MODEL.
 *
 * Tidak pernah mencetak API key. Memuat .env.local tanpa menimpa env yang
 * sudah ada (mis. dari shell/CI).
 *
 * Run: node scripts/verify-mercury.mjs [model]
 */
import fs from "node:fs";

function loadEnv(path) {
  const out = {};
  if (!fs.existsSync(path)) return out;
  for (const raw of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    const dq = String.fromCharCode(34);
    const sq = String.fromCharCode(39);
    if (
      value.length > 1 &&
      ((value[0] === dq && value.at(-1) === dq) ||
        (value[0] === sq && value.at(-1) === sq))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const fileEnv = loadEnv(".env.local");
const getEnv = (key) => process.env[key] || fileEnv[key] || "";

const baseRaw = getEnv("XKIRO_BASE_URL");
const apiKey = getEnv("XKIRO_API_KEY");
const model = process.argv[2] || getEnv("XKIRO_TEXT_MODEL") || "mercury-3";

if (!baseRaw) {
  console.error("FAIL: XKIRO_BASE_URL belum diisi (contoh: https://api.inceptionlabs.ai/v1).");
  process.exit(1);
}
if (!apiKey) {
  console.error("FAIL: XKIRO_API_KEY belum diisi.");
  process.exit(1);
}

const base = baseRaw.trim().replace(/\/+$/, "");
const url = /(^|\/)v1$/.test(base)
  ? `${base}/chat/completions`
  : `${base}/v1/chat/completions`;

console.log(`Base URL : ${base}`);
console.log(`Model    : ${model}`);
console.log(`API key  : terisi (${apiKey.length} karakter, tidak ditampilkan)`);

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
      messages: [
        { role: "user", content: "Halo, balas singkat: halo juga." },
      ],
      max_tokens: 64,
      temperature: 0.2,
    }),
  });

  const rawBody = await res.text();
  if (!res.ok) {
    console.error(`FAIL HTTP ${res.status} ${res.statusText} in ${Date.now() - startedAt}ms`);
    console.error(rawBody.slice(0, 1000));
    process.exit(1);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    console.error(`FAIL: respons bukan JSON (${rawBody.slice(0, 300)})`);
    process.exit(1);
  }

  const choice = parsed.choices?.[0];
  const content = choice?.message?.content ?? "(kosong)";
  console.log(`OK HTTP ${res.status} in ${Date.now() - startedAt}ms`);
  console.log(`Model dipakai : ${parsed.model ?? "(tidak dilaporkan)"}`);
  console.log(`Finish reason : ${choice?.finish_reason ?? "(tidak ada)"}`);
  console.log(`Balasan       : ${JSON.stringify(content)}`);
} catch (err) {
  console.error(`FAIL ${err?.message ?? err}`);
  process.exit(1);
}
