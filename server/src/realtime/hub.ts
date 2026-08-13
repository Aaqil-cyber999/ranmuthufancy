import { Response } from 'express';

export interface RealtimeEvent {
  type: string;
  [key: string]: unknown;
}

// In-memory fan-out for Server-Sent Events. The channel only carries "data
// changed" notifications (event type + entity ids); subscribers re-fetch the
// authoritative data through the normal authenticated API. This hub never
// throws, so a realtime failure can never affect a sale or any other request.
class RealtimeHub {
  private clients = new Set<Response>();

  get clientCount(): number {
    return this.clients.size;
  }

  subscribe(res: Response): void {
    this.clients.add(res);
  }

  unsubscribe(res: Response): void {
    this.clients.delete(res);
  }

  broadcast(event: RealtimeEvent): void {
    if (this.clients.size === 0) return;
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(payload);
      } catch {
        this.clients.delete(res);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
