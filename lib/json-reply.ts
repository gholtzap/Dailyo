import type { ServerResponse } from "node:http";

export function jsonReply<Body>(res: ServerResponse) {
  return (status: number, body: Body) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  };
}
