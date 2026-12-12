import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentAdmin } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

// Public shape — never leak password hashes to the client. Educators also
// carry the ids of the endpoints they are assigned to manage.
function toPublicUser(u: {
  id: string;
  email: string;
  name: string;
  role: string;
  endpoints?: { id: string }[];
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    endpointIds: (u.endpoints ?? []).map((e) => e.id),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

const ROLES = ["admin", "superadmin", "educator"];

const USER_INCLUDE = { endpoints: { select: { id: true } } } as const;

// Validate a requested endpoint assignment list against the DB so the stored
// set only ever contains real endpoint ids.
async function cleanEndpointIds(endpointIds: unknown): Promise<string[]> {
  if (!Array.isArray(endpointIds)) return [];
  const wanted = [
    ...new Set(endpointIds.filter((x): x is string => typeof x === "string")),
  ];
  if (wanted.length === 0) return [];
  const found = await db.endpointAccess.findMany({
    where: { id: { in: wanted } },
    select: { id: true },
  });
  return found.map((f) => f.id);
}

// GET /api/admin-users — list accounts. Superadmins see everything; plain
// admins see only educator accounts (they manage educators, not other admins).
export async function GET() {
  const me = await currentAdmin();
  if (me.role !== "superadmin" && me.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const users = await db.adminUser.findMany({
    orderBy: { createdAt: "asc" },
    where: me.role === "superadmin" ? undefined : { role: "educator" },
    include: USER_INCLUDE,
  });
  // Role priority order: superadmins, then admins, then educators.
  const roleRank: Record<string, number> = { superadmin: 0, admin: 1, educator: 2 };
  users.sort((a, b) => (roleRank[a.role] ?? 3) - (roleRank[b.role] ?? 3));
  return NextResponse.json(users.map(toPublicUser));
}

// POST /api/admin-users — create an account. Superadmins can create any role;
// plain admins can create educator accounts only.
export async function POST(req: NextRequest) {
  const me = await currentAdmin();
  if (me.role !== "superadmin" && me.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { email, name, password, role, endpointIds } = await req.json();

  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanRole = ROLES.includes(role) ? role : "admin";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  }
  if (!cleanName) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }
  if (typeof password !== "string" || password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters" },
      { status: 400 }
    );
  }
  // Admins create educators only — account management for admins/superadmins
  // stays a superadmin capability.
  if (me.role !== "superadmin" && cleanRole !== "educator") {
    return NextResponse.json(
      { error: "Only superadmins can create admin accounts" },
      { status: 403 }
    );
  }

  const existing = await db.adminUser.findUnique({ where: { email: cleanEmail } });
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists" },
      { status: 409 }
    );
  }

  const endpoints = await cleanEndpointIds(endpointIds);

  const user = await db.adminUser.create({
    data: {
      email: cleanEmail,
      name: cleanName,
      password: hashPassword(password),
      role: cleanRole,
      endpoints: { connect: endpoints.map((id) => ({ id })) },
    },
    include: USER_INCLUDE,
  });
  return NextResponse.json(toPublicUser(user), { status: 201 });
}
