type RealtimeListener = (event: Record<string, unknown>) => void;
type StatusListener = (status: 'connected' | 'reconnecting' | 'idle') => void;

const RECONNECT_DELAYS = [1000, 2000, 5000, 10000, 15000];

// Thin wrapper around the native EventSource (SSE) used for real-time change
// notifications. The server channel only carries "data changed" events; actual
// data is re-fetched through the normal API. This client is intentionally
// failure-isolated: if the connection drops, it quietly reconnects with
// backoff (re-reading the current token on every attempt) and never throws.
class RealtimeClient {
  private es: EventSource | null = null;
  private listeners = new Map<string, Set<RealtimeListener>>();
  private statusListeners = new Set<StatusListener>();
  private retryCount = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private status: 'connected' | 'reconnecting' | 'idle' = 'idle';

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.es) {
      this.es.close();
      this.es = null;
    }
    this.setStatus('idle');
  }

  on(type: string, handler: RealtimeListener): () => void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(handler);
    return () => this.off(type, handler);
  }

  off(type: string, handler: RealtimeListener): void {
    this.listeners.get(type)?.delete(handler);
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    try {
      listener(this.status);
    } catch {
      // ignore
    }
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private connect(): void {
    if (this.stopped) return;
    const token = sessionStorage.getItem('token');
    if (!token) return;

    this.setStatus('reconnecting');
    const url = `${window.location.origin}/api/realtime/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);
    this.es = es;

    es.onopen = () => {
      this.retryCount = 0;
      this.setStatus('connected');
    };

    es.onmessage = (event) => {
      try {
        this.dispatch(JSON.parse(event.data) as Record<string, unknown>);
      } catch {
        // ignore malformed frames
      }
    };

    es.onerror = () => {
      es.close();
      this.es = null;
      this.setStatus('reconnecting');
      const delay = RECONNECT_DELAYS[Math.min(this.retryCount, RECONNECT_DELAYS.length - 1)];
      this.retryCount += 1;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
  }

  private dispatch(event: Record<string, unknown>): void {
    const type = String(event.type || '');
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    for (const handler of handlers) {
      try {
        handler(event);
      } catch {
        // a listener must never break realtime handling
      }
    }
  }

  private setStatus(status: 'connected' | 'reconnecting' | 'idle'): void {
    this.status = status;
    for (const listener of this.statusListeners) {
      try {
        listener(status);
      } catch {
        // ignore
      }
    }
  }
}

export const realtimeClient = new RealtimeClient();
