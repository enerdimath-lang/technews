import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { isValidSessionToken, SESSION_COOKIE } from "@/lib/session";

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
      console.error(error);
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

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    // PostgreSQL text cannot hold NUL characters.
    body = JSON.parse(await request.text(), (_key, value) => (typeof value === "string" ? value.replaceAll("\0", "") : value));
  } catch {
    throw new ApiError(400, "The request body must be valid JSON.");
  }
  return schema.parse(body);
}

export type IdContext = { params: Promise<{ id: string }> };
