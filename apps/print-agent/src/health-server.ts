import http from 'node:http';

export interface HealthServer {
  listen(port: number): Promise<void>;
  close(): Promise<void>;
}

// A localhost-only health endpoint: GET /health returns whatever snapshot the agent hands it.
export function createHealthServer(getStatus: () => unknown): HealthServer {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(getStatus()));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  return {
    listen: (port: number) => new Promise((resolve) => server.listen(port, '127.0.0.1', resolve)),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
