"use client";

// ─── User Management (admin section) ───
// Layout: "Admin Accounts" first (full management for superadmins; plain
// admins see and manage educator accounts only), then "My Account" as a
// closed accordion — expand it to edit your display name / password.
// Roles: superadmin manages everything, admin manages content + educators,
// educator manages access overrides inside their assigned endpoints only.

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { AdminUser, EndpointAccess } from "@/lib/types";
import {
  KeyRound,
  Loader2,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserRound,
  GraduationCap,
  ChevronRight,
} from "lucide-react";

type SessionUser = {
  role?: string;
  id?: string;
  email?: string;
  name?: string;
};

function RoleBadge({ role }: { role: string }) {
  if (role === "superadmin") {
    return (
      <Badge className="gap-1 bg-violet-500/15 text-violet-700 dark:text-violet-300">
        <ShieldCheck className="h-3 w-3" /> Superadmin
      </Badge>
    );
  }
  if (role === "educator") {
    return (
      <Badge className="gap-1 bg-sky-500/15 text-sky-700 dark:text-sky-300">
        <GraduationCap className="h-3 w-3" /> Educator
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1">
      <UserRound className="h-3 w-3" /> Admin
    </Badge>
  );
}

// ─── My Account card: every signed-in account can rename itself & reset
//     its own password ───
function MyAccountCard({ me }: { me: SessionUser }) {
  const qc = useQueryClient();
  const meQuery = useQuery({
    queryKey: ["admin-me"],
    queryFn: () =>
      fetch("/api/admin-users/me").then((r) => {
        if (!r.ok) throw new Error("Failed to load");
        return r.json() as Promise<AdminUser>;
      }),
  });

  const [name, setName] = useState("");
  const [hydrated, setHydrated] = useState<string | null>(null);
  if (meQuery.data && hydrated !== meQuery.data.id) {
    setHydrated(meQuery.data.id);
    setName(meQuery.data.name);
  }

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");

  const patchMe = useMutation({
    mutationFn: (body: Record<string, string>) =>
      fetch("/api/admin-users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.error || "Update failed");
        }
        return r.json();
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-me"] });
      toast({ title: "Account updated", description: "Changes are saved." });
    },
    onError: (e: Error) => {
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    },
  });

  const saveName = () => {
    if (!name.trim()) {
      toast({ title: "Name cannot be empty", variant: "destructive" });
      return;
    }
    patchMe.mutate({ name });
  };

  const savePassword = () => {
    if (newPw.length < 8) {
      toast({ title: "New password must be at least 8 characters", variant: "destructive" });
      return;
    }
    if (newPw !== confirmPw) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    patchMe.mutate(
      { currentPassword: currentPw, newPassword: newPw },
      {
        onSuccess: () => {
          setCurrentPw("");
          setNewPw("");
          setConfirmPw("");
        },
      }
    );
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <div>
          <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Display name
          </Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={meQuery.data?.name ?? me.name ?? ""}
            className="mt-1"
          />
        </div>
        <div className="text-xs text-muted-foreground">{me.email ?? meQuery.data?.email}</div>
        <Button onClick={saveName} disabled={patchMe.isPending} className="gap-1.5">
          {patchMe.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pencil className="h-4 w-4" />}
          Save name
        </Button>
      </div>
      <div className="space-y-3">
        <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Reset my password
        </Label>
        <Input
          type="password"
          value={currentPw}
          onChange={(e) => setCurrentPw(e.target.value)}
          placeholder="Current password"
          autoComplete="current-password"
        />
        <Input
          type="password"
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          placeholder="New password (min 8 characters)"
          autoComplete="new-password"
        />
        <Input
          type="password"
          value={confirmPw}
          onChange={(e) => setConfirmPw(e.target.value)}
          placeholder="Confirm new password"
          autoComplete="new-password"
        />
        <Button onClick={savePassword} disabled={patchMe.isPending || !currentPw || !newPw} className="gap-1.5">
          {patchMe.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
          Update password
        </Button>
      </div>
    </div>
  );
}

// ─── My Account section: a closed accordion — expand to edit and save ───
export function MyAccountSection() {
  const { data: session } = useSession();
  const me = (session?.user as SessionUser | undefined) ?? {};
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="overflow-hidden rounded-lg border">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            aria-expanded={open}
            className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left transition hover:bg-muted/40"
          >
            <ChevronRight
              className={cn(
                "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-90"
              )}
            />
            <UserRound className="h-4 w-4 shrink-0 text-primary" />
            <span className="text-sm font-semibold">My Account</span>
            <RoleBadge role={me.role ?? "admin"} />
            <span className="ml-auto text-xs text-muted-foreground">
              {open ? "Collapse" : "Expand to edit"}
            </span>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t p-3">
            <MyAccountCard me={me} />
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

// ─── Endpoint assignment checkbox list (educators only) ───
function EndpointAssignment({
  endpointIds,
  onToggle,
}: {
  endpointIds: string[];
  onToggle: (id: string, checked: boolean) => void;
}) {
  const endpointsQuery = useQuery({
    queryKey: ["endpoints"],
    queryFn: () =>
      fetch("/api/endpoints").then((r) => {
        if (!r.ok) throw new Error("Failed to load");
        return r.json() as Promise<EndpointAccess[]>;
      }),
  });

  if (endpointsQuery.isLoading) {
    return <Skeleton className="h-16 w-full" />;
  }
  const endpoints = endpointsQuery.data ?? [];
  return (
    <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
      {endpoints.length === 0 ? (
        <p className="px-1 py-1 text-xs text-muted-foreground">
          No endpoints yet — create one in Endpoint Access first.
        </p>
      ) : (
        endpoints.map((ep) => (
          <label
            key={ep.id}
            className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm transition hover:bg-muted/40"
          >
            <Checkbox
              checked={endpointIds.includes(ep.id)}
              onCheckedChange={(v) => onToggle(ep.id, v === true)}
            />
            <span className="min-w-0 flex-1 truncate">{ep.name}</span>
            <span className="text-[10px] text-muted-foreground">
              {parseScopeCount(ep)}
            </span>
          </label>
        ))
      )}
    </div>
  );
}

// Scope summary text for an endpoint row in the assignment list.
function parseScopeCount(ep: EndpointAccess): string {
  try {
    const parsed = JSON.parse(ep.courseIds ?? "null");
    if (Array.isArray(parsed)) return `${parsed.length} courses`;
  } catch {
    // fall through
  }
  return "all courses";
}

// ─── Add / edit dialogs ───
function AddUserDialog({
  open,
  onOpenChange,
  isSuper,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  isSuper: boolean;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(isSuper ? "admin" : "educator");
  const [endpointIds, setEndpointIds] = useState<string[]>([]);

  const create = useMutation({
    mutationFn: () =>
      fetch("/api/admin-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role, endpointIds }),
      }).then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.error || "Failed to create account");
        }
        return r.json();
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast({ title: "Account created", description: `${name} can now sign in.` });
      setName("");
      setEmail("");
      setPassword("");
      setRole(isSuper ? "admin" : "educator");
      setEndpointIds([]);
      onOpenChange(false);
    },
    onError: (e: Error) => {
      toast({ title: "Failed to create account", description: e.message, variant: "destructive" });
    },
  });

  const toggleEndpoint = (id: string, checked: boolean) =>
    setEndpointIds((prev) =>
      checked ? [...prev, id] : prev.filter((x) => x !== id)
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add account</DialogTitle>
          <DialogDescription>
            Admins manage content. Educators manage lock settings inside their
            assigned endpoints. Superadmins also manage accounts.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div>
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
          </div>
          <div>
            <Label>Email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="educator@example.com"
            />
          </div>
          <div>
            <Label>Password</Label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
              autoComplete="new-password"
            />
          </div>
          <div>
            <Label>Role</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {isSuper && (
                  <>
                    <SelectItem value="admin">Admin — content only</SelectItem>
                    <SelectItem value="superadmin">Superadmin — manage admins</SelectItem>
                  </>
                )}
                <SelectItem value="educator">Educator — assigned endpoints</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {role === "educator" && (
            <div>
              <Label>Assigned endpoints</Label>
              <p className="mb-1.5 text-[11px] text-muted-foreground">
                The educator will see and manage lock settings for these links only.
              </p>
              <EndpointAssignment endpointIds={endpointIds} onToggle={toggleEndpoint} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={create.isPending || !name.trim() || !email.trim() || password.length < 8}
            className="gap-1.5"
          >
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Create account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({
  user,
  open,
  onOpenChange,
  isSuper,
}: {
  user: AdminUser | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  isSuper: boolean;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [role, setRole] = useState("admin");
  const [endpointIds, setEndpointIds] = useState<string[]>([]);
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  if (user && open && hydratedId !== user.id) {
    setHydratedId(user.id);
    setName(user.name);
    setRole(user.role);
    setEndpointIds(user.endpointIds ?? []);
  }

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      fetch(`/api/admin-users/${user?.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.error || "Update failed");
        }
        return r.json();
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast({ title: "Account updated" });
      onOpenChange(false);
    },
    onError: (e: Error) => {
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    },
  });

  const toggleEndpoint = (id: string, checked: boolean) =>
    setEndpointIds((prev) =>
      checked ? [...prev, id] : prev.filter((x) => x !== id)
    );

  // Plain admins manage educators without changing roles.
  const showRoleSelect = isSuper;
  const showAssignment = isSuper ? role === "educator" : user?.role === "educator";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit account</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div>
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {showRoleSelect && (
            <div>
              <Label>Role</Label>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin — content only</SelectItem>
                  <SelectItem value="superadmin">Superadmin — manage admins</SelectItem>
                  <SelectItem value="educator">Educator — assigned endpoints</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {showAssignment && (
            <div>
              <Label>Assigned endpoints</Label>
              <p className="mb-1.5 text-[11px] text-muted-foreground">
                The educator sees and manages lock settings for these links only.
              </p>
              <EndpointAssignment endpointIds={endpointIds} onToggle={toggleEndpoint} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Cancel
          </Button>
          <Button
            onClick={() =>
              patch.mutate({
                name,
                ...(showRoleSelect ? { role } : {}),
                endpointIds,
              })
            }
            disabled={patch.isPending}
            className="gap-1.5"
          >
            {patch.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  user,
  open,
  onOpenChange,
}: {
  user: AdminUser | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const reset = useMutation({
    mutationFn: () =>
      fetch(`/api/admin-users/${user?.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      }).then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.error || "Reset failed");
        }
        return r.json();
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast({ title: "Password reset", description: `${user?.name} can sign in with the new password.` });
      setPassword("");
      setConfirm("");
      onOpenChange(false);
    },
    onError: (e: Error) => {
      toast({ title: "Password reset failed", description: e.message, variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset password</DialogTitle>
          <DialogDescription>
            Set a new password for {user?.name} ({user?.email}).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="New password (min 8 characters)"
            autoComplete="new-password"
          />
          <Input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Confirm new password"
            autoComplete="new-password"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Cancel
          </Button>
          <Button
            onClick={() => reset.mutate()}
            disabled={reset.isPending || password.length < 8 || password !== confirm}
            className="gap-1.5"
          >
            {reset.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Reset password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main section: Admin Accounts first, then My Account (accordion) ───
export function UserManagementSection() {
  const { data: session } = useSession();
  const me = (session?.user as SessionUser | undefined) ?? {};
  const isSuper = me.role === "superadmin";
  const canManage = isSuper || me.role === "admin";
  const qc = useQueryClient();

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () =>
      fetch("/api/admin-users").then((r) => {
        if (!r.ok) throw new Error("Failed to load");
        return r.json() as Promise<AdminUser[]>;
      }),
    enabled: canManage,
  });

  const [addOpen, setAddOpen] = useState(false);
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [pwUser, setPwUser] = useState<AdminUser | null>(null);
  const [delUser, setDelUser] = useState<AdminUser | null>(null);

  const del = useMutation({
    mutationFn: (user: AdminUser) =>
      fetch(`/api/admin-users/${user.id}`, { method: "DELETE" }).then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.error || "Delete failed");
        }
        return r.json();
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast({ title: "Account deleted" });
      setDelUser(null);
    },
    onError: (e: Error) => {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
      setDelUser(null);
    },
  });

  if (!canManage) return null;

  return (
    <div className="space-y-5">
      {/* Admin accounts — superadmins manage everyone; plain admins manage
          educators only (the API filters the list for them). */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">Admin Accounts</h3>
            <span className="text-xs text-muted-foreground">
              ({usersQuery.data?.length ?? "…"}) —{" "}
              {isSuper
                ? "add, edit, delete or reset passwords"
                : "manage educator accounts and their endpoint assignments"}
            </span>
          </div>
          <Button onClick={() => setAddOpen(true)} size="sm" className="gap-1.5">
            <UserPlus className="h-4 w-4" /> Add account
          </Button>
        </div>

        {usersQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : usersQuery.isError ? (
          <p className="py-2 text-sm text-destructive">Failed to load accounts.</p>
        ) : usersQuery.data?.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted-foreground">
            No educator accounts yet. Use “Add account” to create one.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            {usersQuery.data?.map((u, i) => (
              <div
                key={u.id}
                className={`flex flex-wrap items-center gap-3 px-3 py-2.5 ${
                  i > 0 ? "border-t" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{u.name}</span>
                    {u.id === me.id && (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-primary">
                        You
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {u.email}
                    {u.role === "educator" &&
                      ` · ${u.endpointIds?.length ?? 0} endpoint${(u.endpointIds?.length ?? 0) === 1 ? "" : "s"} assigned`}
                  </p>
                </div>
                <RoleBadge role={u.role} />
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Edit account"
                    onClick={() => setEditUser(u)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Reset password"
                    onClick={() => setPwUser(u)}
                  >
                    <KeyRound className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    title={
                      u.id === me.id
                        ? "You cannot delete your own account"
                        : u.role === "superadmin"
                          ? "Superadmin accounts cannot be deleted"
                          : isSuper || u.role === "educator"
                            ? "Delete account"
                            : "Admins can only delete educator accounts"
                    }
                    disabled={u.id === me.id || u.role === "superadmin" || (!isSuper && u.role !== "educator")}
                    onClick={() => setDelUser(u)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* My Account — closed accordion, expand to edit and save */}
      <MyAccountSection />

      <AddUserDialog open={addOpen} onOpenChange={setAddOpen} isSuper={isSuper} />
      <EditUserDialog
        user={editUser}
        open={!!editUser}
        onOpenChange={(v) => !v && setEditUser(null)}
        isSuper={isSuper}
      />
      <ResetPasswordDialog user={pwUser} open={!!pwUser} onOpenChange={(v) => !v && setPwUser(null)} />

      {/* Delete confirmation */}
      <AlertDialog open={!!delUser} onOpenChange={(v) => !v && setDelUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete account?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the account “{delUser?.name}” ({delUser?.email}). They will
              no longer be able to sign in.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => delUser && del.mutate(delUser)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 text-white cursor-pointer"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
