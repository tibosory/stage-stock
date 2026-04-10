import type { Request, Response, NextFunction } from 'express';

export function apiKeyAuth(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.API_KEY?.trim();
  if (!expected) return next();

  const headerKey =
    (typeof req.headers['x-api-key'] === 'string' && req.headers['x-api-key']) ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '');

  if (headerKey !== expected) {
    res.status(401).json({ error: 'Unauthorized', hint: 'Utilisez X-API-Key ou Authorization: Bearer' });
    return;
  }
  next();
}
