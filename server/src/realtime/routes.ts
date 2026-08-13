import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { realtimeHub } from './hub';

const router = Router();

// Server-Sent Events endpoint. The browser EventSource API cannot send an
// Authorization header, so the caller's access token is passed as a query
// parameter and verified with the same JWT_SECRET used by the authenticate
// middleware. The channel carries only "data changed" notifications; all data
// is re-fetched through the normal authenticated, RBAC-enforced API.
router.get('/stream', (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  try {
    jwt.verify(token, process.env.JWT_SECRET!);
  } catch {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  res.write('data: {"type":"connected"}\n\n');
  realtimeHub.subscribe(res);

  // Keep the connection alive through any intermediaries (idle connections can
  // be dropped); a comment frame is ignored by the EventSource client.
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    realtimeHub.unsubscribe(res);
  });
});

export default router;
