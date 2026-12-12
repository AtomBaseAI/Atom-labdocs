import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, currentAdmin } from "@/lib/auth";
import type { EndpointOverrides } from "@/lib/types";

// ─── Endpoint Access: update / delete a single share link ───
// PUT    /api/endpoints/[id] → rename, re-date, activate/deactivate,
//                             replace the course scope, or replace the
//                             course/lab/module overrides map. Educators may
//                             only replace the overrides of endpoints
//                             assigned to them.
// DELETE /api/endpoints/[id] → remove the endpoint (its URL stops working).
//                             Admins only.

// Validate a requested course scope against the DB so the stored scope only
// ever contains real course ids. Duplicates are dropped, order kept.
async function cleanScope(
  courseIds: unknown
): Promise<string[] | { error: string }> {
  if (!Array.isArray(courseIds)) {
    return { error: "courseIds must be an array of course ids" };
  }
  const wanted = [
    ...new Set(courseIds.filter((c): c is string => typeof c === "string")),
  ];
  if (wanted.length === 0) return [];
  const found = await db.course.findMany({
    where: { id: { in: wanted } },
    select: { id: true },
  });
  const valid = new Set(found.map((f) => f.id));
  return wanted.filter((id) => valid.has(id));
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await currentAdmin();
  if (!session.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const body = await req.json();
  const { name, expiresAt, active, overrides, courseIds } = body;

  // Educators may ONLY manage the overrides (open/lock) of endpoints assigned
  // to them — never rename, re-date, disable or re-scope a link, and never
  // touch endpoints that were not assigned to their account.
  const me = session;
  if (me.role === "educator") {
    const forbidden = [name, expiresAt, active, courseIds].some(
      (v) => v !== undefined
    );
    if (forbidden) {
      return NextResponse.json(
        { error: "Educators can only manage lock settings (overrides)" },
        { status: 403 }
      );
    }
    const user = await db.adminUser.findUnique({
      where: { id: me.id ?? "" },
      include: { endpoints: { select: { id: true } } },
    });
    if (!user?.endpoints.some((e) => e.id === id)) {
      return NextResponse.json(
        { error: "This endpoint is not assigned to you" },
        { status: 403 }
      );
    }
  }

  const data: Record<string, unknown> = {};
  if (name !== undefined) {
    if (!name || !name.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    data.name = name.trim();
  }
  if (expiresAt !== undefined) {
    // null clears the expiry — the link becomes never-expiring.
    if (expiresAt === null) {
      data.expiresAt = null;
    } else {
      const expiry = new Date(expiresAt);
      if (isNaN(expiry.getTime())) {
        return NextResponse.json({ error: "Invalid expiry date" }, { status: 400 });
      }
      data.expiresAt = expiry;
    }
  }
  if (active !== undefined) data.active = !!active;
  if (overrides !== undefined) {
    // Validate the overrides map: keys are course/lab/module ids, values are
    // "open" | "lock".
    const clean: EndpointOverrides = {};
    for (const [key, value] of Object.entries(overrides as Record<string, unknown>)) {
      if (value === "open" || value === "lock") clean[key] = value;
    }
    data.overrides = JSON.stringify(clean);
  }
  if (courseIds !== undefined && courseIds !== null) {
    const cleaned = await cleanScope(courseIds);
    if ("error" in cleaned) {
      return NextResponse.json({ error: cleaned.error }, { status: 400 });
    }
    data.courseIds = JSON.stringify(cleaned);
  }

  const endpoint = await db.endpointAccess.update({ where: { id }, data });
  return NextResponse.json(endpoint);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  await db.endpointAccess.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
