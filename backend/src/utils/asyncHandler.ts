import { NextFunction, Request, RequestHandler, Response } from 'express';

// Wrap an async Express route handler and forward rejections to Express error middleware.
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
