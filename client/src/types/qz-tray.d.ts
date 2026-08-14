declare module 'qz-tray' {
  interface WebSocketConnectOptions {
    host?: string;
    port?: number;
    retries?: number;
    delay?: number;
    timeout?: number;
  }

  interface PrintConfig {
    printer: string;
    copies?: number;
    options?: Record<string, unknown>;
  }

  interface PrintData {
    type: 'raw' | 'pixel' | 'html' | 'pdf' | 'image' | 'command';
    format?: 'plain' | 'base64' | 'hex' | 'file' | 'xml' | 'html';
    flavor?: 'plain' | 'file' | 'base64';
    data: unknown;
    options?: Record<string, unknown>;
  }

  const qz: {
    websocket: {
      connect(options?: WebSocketConnectOptions): Promise<void>;
      disconnect(): Promise<void>;
    };
    printers: {
      find(name?: string): Promise<string | string[] | undefined>;
      getDefault(): Promise<string | undefined>;
    };
    configs: {
      create(name: string): PrintConfig;
    };
    print(config: PrintConfig, data: PrintData[]): Promise<void>;
  };

  export default qz;
}
