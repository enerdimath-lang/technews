import { privateRoute, type IdContext } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";

export const DELETE = privateRoute<IdContext>(async (_request, { params }) => {
  await db().briefingNote.delete({ where: { id: (await params).id } });
  return Response.json({ ok: true });
});
