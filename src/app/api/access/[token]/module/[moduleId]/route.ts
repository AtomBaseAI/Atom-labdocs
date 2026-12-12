import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  parseOverrides,
  parseCourseIds,
  resolveScopedAccess,
} from "@/lib/endpoint-access";

// ─── Endpoint Access: full module content for a share link ───
// GET /api/access/[token]/module/[moduleId]
// Returns a module with its steps (procedure slides) when the endpoint link
// grants access. The module's course must be inside the endpoint's course
// scope. Links are grants: publicly locked content is accessible through
// them by default; hidden content needs an explicit "open" override. Access is resolved through the endpoint's overrides with the most
// specific override winning (module > lab > course): an "open" override
// exposes the module even when it (or an ancestor) is publicly hidden or
// locked; "lock" always blocks. The response embeds the course accent color
// so the viewer can style slides.

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string; moduleId: string }> }
) {
  const { token, moduleId } = await params;

  const endpoint = await db.endpointAccess.findUnique({ where: { token } });
  if (!endpoint || !endpoint.active) {
    return NextResponse.json({ error: "Invalid link" }, { status: 404 });
  }
  // expiresAt null = the link never expires.
  if (endpoint.expiresAt && endpoint.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Link expired" }, { status: 410 });
  }

  const overrides = parseOverrides(endpoint.overrides);
  const scope = parseCourseIds(endpoint.courseIds);

  const mod = await db.module.findUnique({
    where: { id: moduleId },
    include: {
      lab: { include: { course: { include: { group: true } } } },
      steps: { orderBy: { order: "asc" } },
    },
  });
  if (!mod) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Scoped links only serve modules of the courses picked in the wizard.
  if (scope && !scope.includes(mod.lab.course.id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const courseAcc = resolveScopedAccess(
    overrides,
    [mod.lab.course.id],
    mod.lab.course.hidden,
    false
  );
  const labAcc = resolveScopedAccess(
    overrides,
    [mod.lab.id, mod.lab.course.id],
    mod.lab.hidden,
    false
  );

  // A hidden ancestor (unless forced open) means the module isn't reachable
  // through this link at all.
  if (courseAcc.hidden || labAcc.hidden) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // The module itself must be visible: publicly hidden modules stay hidden
  // unless a module/lab/course override forces them open.
  const modAcc = resolveScopedAccess(
    overrides,
    [mod.id, mod.lab.id, mod.lab.course.id],
    mod.hidden,
    false
  );
  if (modAcc.hidden) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (modAcc.locked) {
    return NextResponse.json({ error: "Locked" }, { status: 403 });
  }

  return NextResponse.json({
    ...mod,
    courseTitle: mod.lab.course.title,
    labTitle: mod.lab.title,
    accent: mod.lab.course.group?.color ?? mod.lab.course.color ?? undefined,
  });
}
