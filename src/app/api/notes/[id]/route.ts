import { privateRoute, type IdContext } from "@/lib/api";
import { db } from "@/lib/db";

export const DELETE = privateRoute<IdContext>(async (_request, { params }) => {
  await db().briefingNote.delete({ where: { id: (await params).id } });
  return Response.json({ ok: true });
});
