import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentAdmin } from "@/lib/auth";

// ─── Educator dashboard: assigned endpoints ───
// GET /api/educator/endpoints → the signed-in educator's assigned endpoints
// with everything their dashboard needs (token for the share URL, scope,
// current overrides). Read-only: changes go through PUT /api/endpoints/[id],
// which restricts educators to overrides on assigned endpoints.

export async function GET() {
  const me = await currentAdmin();
  if (!me.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (me.role !== "educator") {
    return NextResponse.json(
      { error: "Educator account required" },
      { status: 403 }
    );
  }
  const user = await db.adminUser.findUnique({
    where: { id: me.id },
    include: {
      endpoints: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!user) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  return NextResponse.json(
    user.endpoints.map((ep) => ({
      id: ep.id,
      name: ep.name,
      token: ep.token,
      expiresAt: ep.expiresAt,
      active: ep.active,
      overrides: ep.overrides,
      courseIds: ep.courseIds,
    }))
  );
}
