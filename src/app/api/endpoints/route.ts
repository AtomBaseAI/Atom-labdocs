import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

// ─── Endpoint Access: presigned-style share links ───
// GET  /api/endpoints          → list all endpoints (admin only)
// POST /api/endpoints          → create an endpoint (name + expiry + course
//                                scope + overrides); the unguessable access
//                                token is generated here.

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const endpoints = await db.endpointAccess.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(endpoints);
}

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

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json();
  const { name, expiresAt, courseIds, overrides } = body;

  if (!name || !name.trim()) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }
  // Expiry: null/absent = the link never expires; a date = time-limited.
  let expiry: Date | null = null;
  if (expiresAt !== undefined && expiresAt !== null) {
    const parsed = new Date(expiresAt);
    if (isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "A valid expiry date in the future is required" },
        { status: 400 }
      );
    }
    expiry = parsed;
  }

  // Course scope picked in the create wizard. Omitted → null = every course
  // (same semantics as legacy endpoints with no scope).
  let scope: string[] | null = null;
  if (courseIds !== undefined && courseIds !== null) {
    const cleaned = await cleanScope(courseIds);
    if ("error" in cleaned) {
      return NextResponse.json({ error: cleaned.error }, { status: 400 });
    }
    scope = cleaned;
  }

  // Optional initial overrides map (validated like PUT below).
  let overridesJson = "{}";
  if (overrides !== undefined && overrides !== null) {
    const clean: Record<string, "open" | "lock"> = {};
    for (const [key, value] of Object.entries(overrides as Record<string, unknown>)) {
      if (value === "open" || value === "lock") clean[key] = value;
    }
    overridesJson = JSON.stringify(clean);
  }

  // 32 hex chars from CSPRNG — unguessable, URL-safe.
  const token = randomBytes(16).toString("hex");

  const endpoint = await db.endpointAccess.create({
    data: {
      name: name.trim(),
      token,
      expiresAt: expiry,
      overrides: overridesJson,
      courseIds: scope === null ? null : JSON.stringify(scope),
    },
  });
  return NextResponse.json(endpoint, { status: 201 });
}
