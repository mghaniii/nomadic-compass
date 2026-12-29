import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  httpRequest: vi.fn(),
  httpsRequest: vi.fn(),
}));

vi.mock('node:dns/promises', () => ({ lookup: mocks.lookup }));
vi.mock('node:http', () => ({ default: { request: mocks.httpRequest } }));
vi.mock('node:https', () => ({ default: { request: mocks.httpsRequest } }));

import { fetchProjectLinkEvidence } from './link-evidence';

type MockRequest = EventEmitter & {
  destroy: ReturnType<typeof vi.fn>;
  end: () => void;
};

type MockResponse = EventEmitter & {
  statusCode: number;
  headers: Record<string, string>;
};

function mockResponse(
  status: number,
  headers: Record<string, string>,
  body = '',
  method: typeof mocks.httpsRequest = mocks.httpsRequest
) {
  method.mockImplementationOnce((_options: unknown, callback: (res: MockResponse) => void) => {
    const req = new EventEmitter() as MockRequest;
    req.destroy = vi.fn();
    req.end = () => {
      const res = new EventEmitter() as MockResponse;
      res.statusCode = status;
      res.headers = headers;
      callback(res);
      queueMicrotask(() => {
        if (body) res.emit('data', Buffer.from(body));
        res.emit('end');
      });
    };
    return req;
  });
}

function htmlResponse(body: string, contentType = 'text/html; charset=utf-8', status = 200) {
  mockResponse(status, { 'content-type': contentType }, body);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('fetchProjectLinkEvidence', () => {
  it('rejects localhost and private hosts before any network call', async () => {
    await expect(fetchProjectLinkEvidence('http://127.0.0.1/project')).rejects.toThrow();
    await expect(fetchProjectLinkEvidence('http://localhost:3000')).rejects.toThrow();
    expect(mocks.lookup).not.toHaveBeenCalled();
    expect(mocks.httpRequest).not.toHaveBeenCalled();
    expect(mocks.httpsRequest).not.toHaveBeenCalled();
  });

  it('rejects domains that resolve to private addresses', async () => {
    mocks.lookup.mockResolvedValue([{ address: '10.0.0.5', family: 4 }]);
    await expect(fetchProjectLinkEvidence('https://internal.example.com')).rejects.toThrow(/internal/i);
    expect(mocks.httpsRequest).not.toHaveBeenCalled();
  });

  it('pins the validated DNS address into the request options', async () => {
    htmlResponse('<title>Proyek</title><p>Konten proyek.</p>');
    await fetchProjectLinkEvidence('https://example.com/project');
    expect(mocks.httpsRequest).toHaveBeenCalledTimes(1);
    const options = mocks.httpsRequest.mock.calls[0][0] as {
      lookup?: (hostname: string, opts: unknown, cb: (err: null, address: string, family: number) => void) => void;
    };
    expect(typeof options.lookup).toBe('function');
    const callback = vi.fn();
    options.lookup?.('example.com', {}, callback);
    expect(callback).toHaveBeenCalledWith(null, '93.184.216.34', 4);
  });

  it('extracts title and readable text while stripping script and style noise', async () => {
    htmlResponse(
      '<html><head><title>Proyek &amp; Karya</title><style>.x{}</style></head><body><script>alert(1)</script><h1>Demo Aplikasi</h1><p>Implementasi nyata manajemen tugas.</p></body></html>'
    );
    const evidence = await fetchProjectLinkEvidence('https://example.com/project');
    expect(evidence.title).toBe('Proyek & Karya');
    expect(evidence.text).toContain('Demo Aplikasi');
    expect(evidence.text).toContain('Implementasi nyata manajemen tugas.');
    expect(evidence.text).not.toContain('alert(1)');
    expect(evidence.text).not.toContain('.x{}');
  });

  it('validates redirects and blocks redirects to private hosts', async () => {
    mockResponse(302, { location: 'https://example.com/next' });
    htmlResponse('<title>Lanjutan</title><p>Halaman proyek yang dapat diverifikasi.</p>');
    const evidence = await fetchProjectLinkEvidence('https://example.com/start');
    expect(evidence.url).toBe('https://example.com/next');
    expect(evidence.title).toBe('Lanjutan');
    expect(mocks.httpsRequest).toHaveBeenCalledTimes(2);

    mocks.httpsRequest.mockClear();
    mockResponse(302, { location: 'http://127.0.0.1/secret' });
    await expect(fetchProjectLinkEvidence('https://example.com/start')).rejects.toThrow();
    expect(mocks.httpsRequest).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported content types and HTTP errors', async () => {
    mockResponse(200, { 'content-type': 'application/pdf' }, 'binary');
    await expect(fetchProjectLinkEvidence('https://example.com/file')).rejects.toThrow(/bukan halaman teks/i);

    mockResponse(404, { 'content-type': 'text/html' }, 'missing');
    await expect(fetchProjectLinkEvidence('https://example.com/missing')).rejects.toThrow(/404/);
  });

  it('caps oversized responses before decoding the whole body', async () => {
    htmlResponse(`<title>Besar</title><p>${'a'.repeat(600 * 1024)}</p>`);
    const evidence = await fetchProjectLinkEvidence('https://example.com/huge');
    expect(evidence.text.length).toBeLessThanOrEqual(12_000);
  });
});
