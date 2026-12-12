import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  parseOverrides,
  parseCourseIds,
  resolveScopedAccess,
} from "@/lib/endpoint-access";

// ─── Endpoint Access: public browse tree for a share link ───
// GET /api/access/[token]
// Validates the token (exists, active, not expired) and returns the course →
// lab → module tree with each node's access resolved through the endpoint's
// overrides ("open" | "lock" per course/lab/module — the most specific
// override wins). The endpoint's course scope (course_ids) limits which
// courses the link includes at all; null scope (legacy links) includes every
// course. Endpoint links are grants: publicly LOCKED content is accessible
// through them by default, while HIDDEN content stays hidden unless an
// override forces it open. Never exposes admin-only data; expired/invalid
// links get valid:false.

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const endpoint = await db.endpointAccess.findUnique({ where: { token } });
  if (!endpoint) {
    return NextResponse.json({ valid: false, reason: "not_found" as const }, { status: 404 });
  }
  if (!endpoint.active) {
    return NextResponse.json({
      valid: false,
      reason: "inactive" as const,
      endpoint: { name: endpoint.name, expiresAt: endpoint.expiresAt },
    });
  }
  // expiresAt null = the link never expires.
  const expired = endpoint.expiresAt ? endpoint.expiresAt.getTime() <= Date.now() : false;
  if (expired) {
    return NextResponse.json({
      valid: false,
      reason: "expired" as const,
      endpoint: { name: endpoint.name, expiresAt: endpoint.expiresAt },
    });
  }

  const overrides = parseOverrides(endpoint.overrides);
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
            include: { _count: { select: { steps: true } } },
          },
        },
      },
    },
  });

  const payload = courses
    // Resolve course access under this endpoint. The public "locked" flag is
    // deliberately ignored (links are grants) — only an explicit override
    // "lock" locks. Hidden courses are excluded unless forced open.
    .map((course) => {
      const cAcc = resolveScopedAccess(overrides, [course.id], course.hidden, false);
      if (cAcc.hidden) return null;
      return {
        id: course.id,
        title: course.title,
        icon: course.icon,
        color: course.color,
        locked: cAcc.locked,
        group: course.group
          ? { name: course.group.name, icon: course.group.icon, color: course.group.color }
          : null,
        labs: course.labs
          .map((lab) => {
            // Lab override wins over the course override; with no lab
            // override, the course's effective state propagates down.
            const lAcc = resolveScopedAccess(
              overrides,
              [lab.id, course.id],
              lab.hidden,
              false
            );
            if (lAcc.hidden) return null;
            return {
              id: lab.id,
              title: lab.title,
              locked: lAcc.locked,
              linkType: lab.linkType,
              linkUrl: lab.linkUrl,
              modules: lab.modules
                .map((mod) => {
                  // Module override wins over lab/course overrides: an
                  // "open" module opens even inside a locked course (useful
                  // as a preview), a "lock"ed module stays visible but
                  // locked. Without any override the lab's effective state
                  // and the module's public flags apply.
                  const mAcc = resolveScopedAccess(
                    overrides,
                    [mod.id, lab.id, course.id],
                    mod.hidden,
                    false
                  );
                  if (mAcc.hidden) return null;
                  return {
                    id: mod.id,
                    title: mod.title,
                    locked: mAcc.locked,
                    stepCount: mod._count?.steps ?? 0,
                    overview: mod.overview,
                    flowHidden: mod.flowHidden,
                    outputHidden: mod.outputHidden,
                    explanationHidden: mod.explanationHidden,
                  };
                })
                .filter((m): m is NonNullable<typeof m> => m !== null),
            };
          })
          .filter((l): l is NonNullable<typeof l> => l !== null),
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  return NextResponse.json({
    valid: true,
    endpoint: { name: endpoint.name, expiresAt: endpoint.expiresAt },
    courses: payload,
  });
}
