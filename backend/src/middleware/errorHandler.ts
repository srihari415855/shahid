import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed.',
      details: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (typeof err === 'object' && err !== null) {
    const parserErr = err as { type?: string; status?: number };
    if (parserErr.type === 'entity.parse.failed' || (err instanceof SyntaxError && parserErr.status === 400)) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    if (parserErr.type === 'entity.too.large' || parserErr.status === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
  }

  if (env.nodeEnv !== 'test') {
    console.error('[AGRINEX Error]', err instanceof Error ? err.message : 'Unknown error');
  }

  res.status(500).json({
    error: 'An unexpected server error occurred. Please try again later.',
  });
}
