import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentAdmin } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

type Params = { params: Promise<{ id: string }> };

// PATCH /api/admin-users/[id] — edit name / role / endpoint assignments, or
// reset a password. Superadmins manage any account; plain admins manage
// educator accounts only (name, password, endpoints — not roles). Self-edits
// are restricted: own role can't be changed here and own password must be
// changed through /api/admin-users/me (which verifies the current password),
// so an account can't get locked out.
export async function PATCH(req: NextRequest, { params }: Params) {
  const me = await currentAdmin();
  if (me.role !== "superadmin" && me.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const target = await db.adminUser.findUnique({
    where: { id },
    include: { endpoints: { select: { id: true } } },
  });
  if (!target) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  // Admins may only modify educator accounts.
  if (me.role === "admin" && target.role !== "educator") {
    return NextResponse.json(
      { error: "Admins can only manage educator accounts" },
      { status: 403 }
    );
  }

  const { name, role, password, endpointIds } = await req.json();
  const data: {
    name?: string;
    role?: string;
    password?: string;
    endpoints?: { set: { id: string }[] };
  } = {};

  if (name !== undefined) {
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!cleanName) {
      return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
    }
    data.name = cleanName;
  }

  if (role !== undefined) {
    // Role changes are a superadmin capability only.
    if (me.role !== "superadmin") {
      return NextResponse.json(
        { error: "Only superadmins can change roles" },
        { status: 403 }
      );
    }
    if (target.id === me.id) {
      return NextResponse.json(
        { error: "You cannot change your own role" },
        { status: 400 }
      );
    }
    if (role !== "admin" && role !== "superadmin" && role !== "educator") {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }
    data.role = role;
  }

  if (endpointIds !== undefined) {
    // Only meaningful for educators; harmless to store otherwise.
    if (!Array.isArray(endpointIds)) {
      return NextResponse.json(
        { error: "endpointIds must be an array of endpoint ids" },
        { status: 400 }
      );
    }
    const wanted = [
      ...new Set(endpointIds.filter((x): x is string => typeof x === "string")),
    ];
    const found = wanted.length
      ? await db.endpointAccess.findMany({
          where: { id: { in: wanted } },
          select: { id: true },
        })
      : [];
    data.endpoints = { set: found.map((f) => ({ id: f.id })) };
  }

  if (password !== undefined) {
    if (target.id === me.id) {
      return NextResponse.json(
        { error: "Use My Account to change your own password" },
        { status: 400 }
      );
    }
    if (typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }
    data.password = hashPassword(password);
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const user = await db.adminUser.update({
    where: { id },
    data,
    include: { endpoints: { select: { id: true } } },
  });
  const { password: _pw, ...publicUser } = user;
  return NextResponse.json({
    ...publicUser,
    endpointIds: publicUser.endpoints.map((e) => e.id),
  });
}

// DELETE /api/admin-users/[id] — remove an account. Superadmins can delete
// any non-superadmin; plain admins can delete educator accounts only.
// Guardrails: you can't delete yourself and superadmin accounts can't be
// deleted, so the panel always keeps at least one working superadmin.
export async function DELETE(_req: NextRequest, { params }: Params) {
  const me = await currentAdmin();
  if (me.role !== "superadmin" && me.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const target = await db.adminUser.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  if (me.role === "admin" && target.role !== "educator") {
    return NextResponse.json(
      { error: "Admins can only delete educator accounts" },
      { status: 403 }
    );
  }
  if (target.id === me.id) {
    return NextResponse.json(
      { error: "You cannot delete your own account" },
      { status: 400 }
    );
  }
  if (target.role === "superadmin") {
    return NextResponse.json(
      { error: "Superadmin accounts cannot be deleted" },
      { status: 400 }
    );
  }
  await db.adminUser.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
