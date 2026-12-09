import { Response } from 'express';

export function rpcSuccess(res: Response, result: any, id: number) {
  res.json({
    jsonrpc: '2.0',
    result,
    id
  });
}

// A raw error can carry the RPC URL and its API key (ethers adds `url` and puts
// it in the message), so only fields known to be safe are returned
function getErrorData(e: unknown) {
  if (typeof e !== 'object' || e === null) return e;

  const { code, reason, baseError, issues } = e as Record<string, unknown>;
  return { code, reason, baseError, issues };
}

export function rpcError(res: Response, code: number, e: unknown, id: number) {
  res.status(code).json({
    jsonrpc: '2.0',
    error: {
      code,
      message: 'unauthorized',
      data: getErrorData(e)
    },
    id
  });
}

export const sleep = (ms: number) =>
  new Promise(resolve => setTimeout(resolve, ms));
