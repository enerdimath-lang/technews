import { z } from "zod";
import { ApiError, route } from "@/modules/shared/api";
import { secretMatches } from "@/modules/shared/session";

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/**
 * For the endpoints n8n calls. n8n sends the shared secret (N8N_API_KEY in .env) in the
 * X-N8N-SECRET header. With no secret set, every call is refused.
 */
export function n8nRoute<C>(handler: Handler<C>): Handler<C> {
  return route(async (request, context) => {
    if (!process.env.N8N_API_KEY) throw new ApiError(503, "N8N_API_KEY is not set on the server.");
    if (!secretMatches(request.headers.get("x-n8n-secret"), process.env.N8N_API_KEY)) throw new ApiError(401, "Unauthorized");
    return handler(request, context);
  });
}

/** An id from the URL. Anything that is not a UUID is a 404, not a database error. */
export async function uuidParam(params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, "That item no longer exists.");
  return id;
}
