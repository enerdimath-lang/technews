import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { log } from "@/modules/shared/logger";
import { isValidSessionToken, SESSION_COOKIE } from "@/modules/shared/session";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const hasSession = async () => isValidSessionToken((await cookies()).get(SESSION_COOKIE)?.value);

/** Pages call this as well as the proxy, so one bypass is not enough to read private data. */
export async function requirePageSession() {
  if (!(await hasSession())) redirect("/login");
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/** Turns thrown errors into JSON responses without leaking internals. */
export function route<C>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
      if (error instanceof z.ZodError) {
        const issue = error.issues[0];
        const field = issue?.path.join(".");
        return Response.json({ error: `${field ? `${field}: ` : ""}${issue?.message ?? "Invalid request"}` }, { status: 400 });
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return Response.json({ error: "That item no longer exists." }, { status: 404 });
      }
      log.error("api.unhandled_error", { requestId: request.headers.get("x-request-id"), method: request.method, path: new URL(request.url).pathname, error });
      return Response.json({ error: "Something went wrong on the server. Check the logs." }, { status: 500 });
    }
  };
}

/** Same as route(), but only for the signed-in user. */
export function privateRoute<C>(handler: Handler<C>): Handler<C> {
  return route(async (request, context) => {
    if (!(await hasSession())) throw new ApiError(401, "Please sign in again.");
    return handler(request, context);
  });
}

/** The largest field anywhere is a 50,000-character note, so nothing honest comes close to this. */
export const MAX_BODY_BYTES = 512 * 1024;

/** Reads the body but stops at the limit, so a huge upload cannot fill the server's memory. */
async function readLimitedText(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw new ApiError(413, "That request is too large.");
  if (!request.body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BODY_BYTES) throw new ApiError(413, "That request is too large.");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await readLimitedText(request);
  let body: unknown;
  try {
    // PostgreSQL text cannot hold NUL characters.
    body = JSON.parse(text, (_key, value) => (typeof value === "string" ? value.replaceAll("\0", "") : value));
  } catch {
    throw new ApiError(400, "The request body must be valid JSON.");
  }
  return schema.parse(body);
}

export type IdContext = { params: Promise<{ id: string }> };
