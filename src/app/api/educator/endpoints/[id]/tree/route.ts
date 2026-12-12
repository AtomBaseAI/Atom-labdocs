import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentAdmin } from "@/lib/auth";
import { parseCourseIds } from "@/lib/endpoint-access";

type Params = { params: Promise<{ id: string }> };

// ─── Educator dashboard: full scoped tree of one assigned endpoint ───
// GET /api/educator/endpoints/[id]/tree → the endpoint (metadata + current
// overrides) plus its scoped course → lab → module tree with raw public
// flags. Hidden labs/modules are INCLUDED (unlike the public /access view)
// so the educator can force them open. Only assigned educators may call it;
// each endpoint's tree is separate — never merged across endpoints.

export async function GET(_req: NextRequest, { params }: Params) {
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
  const { id } = await params;

  const user = await db.adminUser.findUnique({
    where: { id: me.id },
    include: { endpoints: { select: { id: true } } },
  });
  if (!user?.endpoints.some((e) => e.id === id)) {
    return NextResponse.json(
      { error: "This endpoint is not assigned to you" },
      { status: 403 }
    );
  }

  const endpoint = await db.endpointAccess.findUnique({ where: { id } });
  if (!endpoint) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const scope = parseCourseIds(endpoint.courseIds);
  const courses = await db.course.findMany({
    // Scoped links only include the courses picked in the wizard; legacy
    // links (scope null) include everything.
    where: scope ? { id: { in: scope } } : undefined,
    orderBy: { order: "asc" },
    include: {
      group: true,
      labs: {
        orderBy: { order: "asc" },
        include: {
          modules: {
            orderBy: { order: "asc" },
            select: { id: true, title: true, hidden: true, locked: true },
          },
        },
      },
    },
  });

  return NextResponse.json({
    endpoint: {
      id: endpoint.id,
      name: endpoint.name,
      token: endpoint.token,
      expiresAt: endpoint.expiresAt,
      active: endpoint.active,
      overrides: endpoint.overrides,
      courseIds: endpoint.courseIds,
    },
    courses,
  });
}
