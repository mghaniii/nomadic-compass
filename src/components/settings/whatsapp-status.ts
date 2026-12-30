export async function loadStatus(signal?: AbortSignal) {
  try {
    const response = await fetch('/api/horizon/whatsapp/status', {
      cache: 'no-store',
      signal,
    });
    const json = await response.json();
    const phone = json?.data?.phoneNumber;
    if (
      response.ok &&
      json?.success &&
      (phone === null || typeof phone === 'string')
    ) {
      return {
        phone: phone?.trim().length > 5 ? String(phone) : null,
        state: 'ok' as const,
      };
    }
  } catch {
    // A failed check is distinct from a confirmed unlinked account.
  }
  return { phone: null, state: 'error' as const };
}
