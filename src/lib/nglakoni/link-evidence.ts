import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isBlockedAddress, validateProjectUrl } from './domain';

const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_TEXT_LENGTH = 12_000;
const FETCH_TIMEOUT_MS = 8_000;
const ALLOWED_CONTENT_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain'];

export interface LinkEvidence {
  url: string;
  title: string;
  text: string;
  contentType: string;
}

interface ResolvedAddress {
  address: string;
  family: number;
}

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Uint8Array;
}

function stripBrackets(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').trim().toLowerCase();
}

/**
 * Validate hostname + resolve DNS once, returning only public addresses.
 * The resolved address is later pinned into the HTTP request (`lookup`) so a
 * second DNS answer cannot rebind the request to an internal host.
 */
async function resolvePublicAddresses(hostname: string): Promise<ResolvedAddress[] | null> {
  const host = stripBrackets(hostname);
  if (isBlockedAddress(host)) {
    throw new Error('Tautan mengarah ke alamat internal.');
  }

  const literalFamily = isIP(host);
  if (literalFamily !== 0) return null;

  let addresses: ResolvedAddress[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Domain tautan tidak dapat ditemukan.');
  }

  if (addresses.length === 0 || addresses.some((entry) => isBlockedAddress(entry.address))) {
    throw new Error('Tautan mengarah ke alamat internal.');
  }
  return addresses;
}

function requestOnce(
  url: URL,
  addresses: ResolvedAddress[] | null
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;
    const hostname = stripBrackets(url.hostname);
    const port = url.port ? Number(url.port) : isHttps ? 443 : 80;

    const options: https.RequestOptions = {
      method: 'GET',
      hostname,
      port,
      path: `${url.pathname}${url.search}`,
      agent: false,
      headers: {
        'User-Agent': 'NomadicCompassProofVerifier/1.0',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        'Accept-Encoding': 'identity',
      },
    };

    if (isHttps) {
      options.servername = hostname;
    }

    if (addresses && addresses.length > 0) {
      const pinned = addresses[0];
      options.lookup = ((
        _hostname: string,
        _opts: unknown,
        callback: (err: NodeJS.ErrnoException | null, address: string, family: number) => void
      ) => {
        callback(null, pinned.address, pinned.family);
      }) as unknown as https.RequestOptions['lookup'];
    }

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };

    const req = lib.request(options, (res) => {
      const status = res.statusCode ?? 0;
      const headers = res.headers;
      const chunks: Buffer[] = [];
      let total = 0;

      res.on('data', (chunk: Buffer) => {
        if (total >= MAX_RESPONSE_BYTES) return;
        const remaining = MAX_RESPONSE_BYTES - total;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        chunks.push(slice);
        total += slice.length;
        if (total >= MAX_RESPONSE_BYTES) {
          const body = new Uint8Array(Buffer.concat(chunks));
          settle(() => resolve({ status, headers, body }));
          req.destroy();
        }
      });
      res.on('end', () => {
        const body = new Uint8Array(Buffer.concat(chunks));
        settle(() => resolve({ status, headers, body }));
      });
      res.on('error', () => {
        settle(() => reject(new Error('Respons tautan tidak dapat dibaca.')));
      });
    });

    timer = setTimeout(() => {
      req.destroy();
      settle(() => reject(new Error('Waktu akses tautan habis.')));
    }, FETCH_TIMEOUT_MS);

    req.on('error', () => {
      settle(() => reject(new Error('Tautan tidak dapat diakses.')));
    });

    req.end();
  });
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    });
}

function cleanText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function htmlToReadableText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = cleanText(decodeHtmlEntities(titleMatch?.[1] ?? '')).slice(0, 240);
  const withoutNoise = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
  const text = cleanText(decodeHtmlEntities(withoutNoise.replace(/<[^>]+>/g, ' '))).slice(0, MAX_TEXT_LENGTH);
  return { title, text };
}

/**
 * Fetch public project-link evidence with SSRF defenses:
 * http(s) only, hostname/IP checks on every hop, DNS answers pinned per
 * request (no rebinding), redirect limit, timeout, response-size limit, and
 * MIME allowlist. Never executes page JavaScript or sends credentials/cookies.
 */
export async function fetchProjectLinkEvidence(rawUrl: string): Promise<LinkEvidence> {
  let current = validateProjectUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = new URL(current);
    const addresses = await resolvePublicAddresses(parsed.hostname);
    const response = await requestOnce(parsed, addresses);

    if (response.status >= 300 && response.status < 400) {
      const locationHeader = response.headers.location;
      const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
      if (!location) throw new Error('Tautan mengalihkan tanpa tujuan yang valid.');
      if (hop === MAX_REDIRECTS) throw new Error('Terlalu banyak pengalihan tautan.');
      current = validateProjectUrl(new URL(location, current).toString());
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Tautan mengembalikan status HTTP ${response.status}.`);
    }

    const rawContentType = String(response.headers['content-type'] ?? '');
    const contentType = rawContentType.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.includes(contentType)) {
      throw new Error('Konten tautan bukan halaman teks yang dapat diverifikasi.');
    }

    const rawText = new TextDecoder('utf-8', { fatal: false }).decode(response.body);
    if (contentType === 'text/plain') {
      return {
        url: current,
        title: stripBrackets(parsed.hostname),
        text: cleanText(rawText).slice(0, MAX_TEXT_LENGTH),
        contentType,
      };
    }
    const { title, text } = htmlToReadableText(rawText);
    return { url: current, title: title || stripBrackets(parsed.hostname), text, contentType };
  }

  throw new Error('Terlalu banyak pengalihan tautan.');
}
