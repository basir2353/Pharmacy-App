type Listener = (online: boolean) => void;

let onlineState = true;
let probing = false;
const listeners = new Set<Listener>();

export function getIsOnline(): boolean {
  return onlineState;
}

export function subscribeConnectivity(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setOnline(next: boolean) {
  if (next === onlineState) return;
  onlineState = next;
  listeners.forEach((listener) => listener(next));
}

export function markTransportSuccess(): void {
  setOnline(true);
}

export function markTransportFailure(): void {
  setOnline(false);
}

export async function probeConnectivity(baseUrl: string): Promise<boolean> {
  if (probing) return onlineState;
  probing = true;
  const base = baseUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${base}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    setOnline(response.ok);
    return onlineState;
  } catch {
    setOnline(false);
    return false;
  } finally {
    clearTimeout(timeout);
    probing = false;
  }
}
