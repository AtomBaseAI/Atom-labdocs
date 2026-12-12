"use client";

// ─── Endpoint Access (admin section) ───
// Presigned-style share links: admins create a named, expiring URL
// (/access/<token>), pick the courses the link includes, and customize which
// courses, labs and modules are open or locked through it — completely
// independent of the default public hidden/locked setup. A link with "open"
// on a node exposes that node and everything inside it (even publicly
// hidden/locked labs, modules and slides); "lock" makes it visible but
// locked; unlisted nodes keep their default public behavior. The most
// specific override wins (module > lab > course).
//
// UI notes: both dialogs are 80vw × 80vh. Create is a 3-step wizard
// (Details → Courses → Access). Both dialogs show the access tree as nested
// accordions (courses → labs → modules). They stay mounted and are toggled
// through the `open` prop so Radix exit animations run, and the per-node
// access choice is a segmented button group instead of a Radix Select (a
// Select inside a scrollable dialog body used to glitch).

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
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
import type { Course, EndpointAccess, EndpointOverrides, Lab } from "@/lib/types";
import { parseOverrides, parseCourseIds } from "@/lib/endpoint-access";
import {
  AccessTree,
  AccessTreeLegend,
  type AccessOverrideValue,
  type AccessTreeCourse,
} from "@/components/admin/endpoint-access-tree";
import {
  Plus,
  Copy,
  Pencil,
  Trash2,
  Link2,
  ExternalLink,
  Loader2,
  Check,
  ChevronLeft,
  BookText,
  ListChecks,
  SlidersHorizontal,
  FileText,
} from "lucide-react";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to load");
  return res.json();
}

// Format a Date for a <input type="datetime-local"> in the local timezone.
function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

// Shared sizing for the endpoint dialogs: exactly 80% of the screen in both
// dimensions. Flex column so header / scrollable body / footer fill the
// modal without nested scrollbars fighting each other.
const ENDPOINT_DIALOG_SIZE =
  "h-[80vh] w-[80vw] max-w-[80vw] max-h-[80vh] sm:max-w-[80vw] flex flex-col gap-0 overflow-hidden p-0";

// Tree shape returned by /api/courses?withNested=1&admin=1 (full courses and
// labs, trimmed module rows for the lockable module leaves).
type NestedCourses = (Course & {
  labs: (Lab & { modules: { id: string; title: string; hidden: boolean; locked: boolean }[] })[];
})[];

export function EndpointAccessSection() {
  const qc = useQueryClient();
  const endpointsQuery = useQuery({
    queryKey: ["endpoints"],
    queryFn: () => fetchJson<EndpointAccess[]>("/api/endpoints"),
  });
  // Course → lab → module tree for the wizard's course picker + access panel.
  const coursesQuery = useQuery({
    queryKey: ["endpoint-tree"],
    queryFn: () => fetchJson<NestedCourses>("/api/courses?withNested=1&admin=1"),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EndpointAccess | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EndpointAccess | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["endpoints"] });
  };

  const toggleActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      fetch("/api/endpoints/" + id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      }),
    onSuccess: () => {
      invalidate();
      toast({ title: "Endpoint updated" });
    },
    onError: () =>
      toast({ title: "Update failed", variant: "destructive" }),
  });

  const deleteEndpoint = useMutation({
    mutationFn: (id: string) =>
      fetch("/api/endpoints/" + id, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
      toast({ title: "Endpoint deleted", description: "Its link no longer works." });
    },
    onError: () =>
      toast({ title: "Delete failed", variant: "destructive" }),
  });

  const copyLink = async (token: string) => {
    const url = `${window.location.origin}/access/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied", description: url });
    } catch {
      toast({ title: "Copy failed", description: url, variant: "destructive" });
    }
  };

  // After a create, just refresh the list — the wizard stays closed and the
  // admin customizes access later via the pencil button (opening the edit
  // dialog automatically right after create made it look like the dialog
  // "closed and reopened").
  const handleCreated = (_ep: EndpointAccess) => {
    invalidate();
  };

  const endpoints = endpointsQuery.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-xs text-muted-foreground">
          Create time-limited or never-expiring share links, pick the courses
          they include, and open or lock labs, modules and slides. Links are
          grants: publicly locked content opens through them, hidden content
          stays hidden unless forced open.
        </p>
        <Button size="sm" className="gap-1.5" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New endpoint
        </Button>
      </div>

      {endpointsQuery.isLoading ? (
        <div className="space-y-2">
          {[...Array(2)].map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : endpoints.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No endpoints yet. Create one to generate a customizable share link.
        </p>
      ) : (
        <div className="space-y-2">
          {endpoints.map((ep) => {
            const expired = !!ep.expiresAt && new Date(ep.expiresAt).getTime() <= Date.now();
            const scopeCount = parseCourseIds(ep.courseIds);
            return (
              <div
                key={ep.id}
                className="flex flex-wrap items-center gap-3 border p-3 transition hover:border-primary/40 hover:bg-muted/30"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center bg-primary/10">
                  <Link2 className="h-4 w-4 text-primary" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {ep.name}
                    {expired ? (
                      <Badge variant="destructive" className="text-[9px] uppercase">
                        Expired
                      </Badge>
                    ) : ep.active ? (
                      <Badge className="bg-emerald-600 text-[9px] uppercase text-white">
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[9px] uppercase">
                        Disabled
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[9px] uppercase">
                      {scopeCount === null
                        ? "All courses"
                        : `${scopeCount.length} course${scopeCount.length === 1 ? "" : "s"}`}
                    </Badge>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    /access/{ep.token} ·{" "}
                    {ep.expiresAt ? `expires ${formatDate(ep.expiresAt)}` : "never expires"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    checked={ep.active}
                    disabled={expired}
                    onCheckedChange={(v) =>
                      toggleActive.mutate({ id: ep.id, active: v })
                    }
                    aria-label="Toggle endpoint active"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => copyLink(ep.token)}
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy link
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    title="Open link"
                    onClick={() =>
                      window.open(`/access/${ep.token}`, "_blank")
                    }
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    title="Customize access"
                    onClick={() => {
                      setEditTarget(ep);
                      setEditOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    title="Delete endpoint"
                    onClick={() => setDeleteTarget(ep)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create wizard — kept mounted so open/close animations run */}
      <CreateEndpointWizard
        open={createOpen}
        onOpenChange={setCreateOpen}
        courses={coursesQuery.data ?? []}
        coursesLoading={coursesQuery.isLoading}
        onCreated={handleCreated}
      />

      {/* Edit dialog — keyed by endpoint id so its form state always
          initializes from the endpoint being customized */}
      {editTarget && (
        <EditEndpointDialog
          key={editTarget.id}
          open={editOpen}
          endpoint={editTarget}
          courses={coursesQuery.data ?? []}
          coursesLoading={coursesQuery.isLoading}
          onOpenChange={(open) => {
            if (!open) setEditOpen(false);
          }}
          onSaved={invalidate}
        />
      )}

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete endpoint?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.name}” will be permanently deleted and its link
              (/access/{deleteTarget?.token}) will stop working immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteEndpoint.mutate(deleteTarget.id)}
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

// ─── Wizard steps metadata ───
const WIZARD_STEPS = [
  { n: 1, label: "Details", icon: FileText },
  { n: 2, label: "Courses", icon: ListChecks },
  { n: 3, label: "Access", icon: SlidersHorizontal },
] as const;

function Stepper({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-1.5">
      {WIZARD_STEPS.map((s, i) => {
        const done = step > s.n;
        const current = step === s.n;
        return (
          <div key={s.n} className="flex items-center gap-1.5">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-colors",
                current
                  ? "bg-primary text-primary-foreground"
                  : done
                    ? "bg-emerald-600 text-white"
                    : "bg-muted text-muted-foreground"
              )}
            >
              {done ? <Check className="h-3 w-3" /> : s.n}
            </span>
            <span
              className={cn(
                "text-xs font-medium",
                current ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {s.label}
            </span>
            {i < WIZARD_STEPS.length - 1 && (
              <span className="mx-1.5 h-px w-10 bg-border" aria-hidden />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Create wizard (80vw × 80vh): Details → Courses → Access ───
function CreateEndpointWizard({
  open,
  onOpenChange,
  courses,
  coursesLoading,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: NestedCourses;
  coursesLoading: boolean;
  onCreated: (endpoint: EndpointAccess) => void;
}) {
  const defaultExpiry = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return toLocalInputValue(d);
  }, []);
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [expires, setExpires] = useState(defaultExpiry);
  // Expiry mode: "limited" (current behavior — pick a date) or "never".
  const [expiryMode, setExpiryMode] = useState<"limited" | "never">("limited");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [overrides, setOverrides] = useState<EndpointOverrides>({});
  const [saving, setSaving] = useState(false);

  // Fresh wizard every time it opens (it stays mounted now) — detected by
  // comparing renders (adjusting state during render).
  const [prevOpen, setPrevOpen] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setStep(1);
      setName("");
      setExpires(defaultExpiry);
      setExpiryMode("limited");
      setSelectedIds(new Set());
      setOverrides({});
      setSaving(false);
    }
  }

  const toggleCourse = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectAllCourses = () =>
    setSelectedIds(new Set(courses.map((c) => c.id)));

  const clearSelection = () => setSelectedIds(new Set());

  const setOverride = (id: string, value: AccessOverrideValue) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (value === "inherit") delete next[id];
      else next[id] = value;
      return next;
    });
  };

  const goNext = () => {
    if (step === 1 && !name.trim()) {
      toast({ title: "Name is required", variant: "destructive" });
      return;
    }
    if (step === 2 && selectedIds.size === 0) {
      toast({
        title: "Pick at least one course",
        description: "The link can only include courses you select here.",
        variant: "destructive",
      });
      return;
    }
    setStep((s) => Math.min(3, s + 1));
  };

  const create = async () => {
    if (expiryMode === "limited" && (!expires || isNaN(new Date(expires).getTime()))) {
      toast({ title: "Pick a valid expiry date", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          expiresAt:
            expiryMode === "never" ? null : new Date(expires).toISOString(),
          courseIds: [...selectedIds],
          overrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Create failed");
      toast({
        title: "Endpoint created",
        description: `${selectedIds.size} course${selectedIds.size === 1 ? "" : "s"} shared. Use the pencil icon to customize access anytime.`,
      });
      onOpenChange(false);
      onCreated(data as EndpointAccess);
    } catch (err) {
      toast({
        title: "Create failed",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  // Only the courses picked in step 2 appear in the step 3 access tree.
  const scopedCourses: AccessTreeCourse[] = useMemo(
    () =>
      courses
        .filter((c) => selectedIds.has(c.id))
        .map((c) => ({
          id: c.id,
          title: c.title,
          hidden: c.hidden,
          locked: c.locked,
          group: c.group
            ? { name: c.group.name, icon: c.group.icon, color: c.group.color }
            : null,
          labs: c.labs.map((l) => ({
            id: l.id,
            title: l.title,
            hidden: l.hidden,
            locked: l.locked,
            modules: (l.modules ?? []).map((m) => ({
              id: m.id,
              title: m.title,
              hidden: m.hidden,
              locked: m.locked,
            })),
          })),
        })),
    [courses, selectedIds]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={ENDPOINT_DIALOG_SIZE} showCloseButton={open}>
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>New endpoint access link</DialogTitle>
          <div className="pt-1">
            <Stepper step={step} />
          </div>
        </DialogHeader>

        {/* Step 1 — details */}
        {step === 1 && (
          <div className="flex flex-1 items-center justify-center overflow-y-auto px-6 py-4">
            <div className="w-full max-w-md space-y-4">
              <div>
                <Label className="text-xs">Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Batch 2026 — DevOps cohort"
                  className="mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Expiry</Label>
                <div className="mt-1.5 flex items-center gap-2">
                  {(
                    [
                      { value: "limited", label: "Time limited" },
                      { value: "never", label: "Never expires" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setExpiryMode(opt.value)}
                      className={cn(
                        "cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition",
                        expiryMode === opt.value
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {expiryMode === "limited" ? (
                  <>
                    <Input
                      type="datetime-local"
                      value={expires}
                      onChange={(e) => setExpires(e.target.value)}
                      className="mt-2"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      The link stops working after this moment. You can change it later.
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    The link stays working until it is disabled or deleted.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Step 2 — course picker */}
        {step === 2 && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-6 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Pick the courses this link includes. Only these will be shared
                through it.
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{selectedIds.size}</span>{" "}
                  of {courses.length} selected
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={selectAllCourses}
                >
                  <Check className="h-3.5 w-3.5" /> Select all courses
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={clearSelection}
                >
                  Clear
                </Button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {coursesLoading ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {[...Array(6)].map((_, i) => (
                    <Skeleton key={i} className="h-16 rounded-xl" />
                  ))}
                </div>
              ) : courses.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No courses yet. Create courses first.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {courses.map((course) => {
                    const selected = selectedIds.has(course.id);
                    const accent = course.group?.color ?? course.color ?? "#0d9488";
                    return (
                      <button
                        key={course.id}
                        type="button"
                        onClick={() => toggleCourse(course.id)}
                        aria-pressed={selected}
                        className={cn(
                          "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-all",
                          selected
                            ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                            : "border-border bg-background hover:border-primary/40 hover:bg-muted/30"
                        )}
                      >
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg"
                          style={{ background: accent + "22" }}
                        >
                          {course.icon ? (
                            <span className="leading-none">{course.icon}</span>
                          ) : (
                            <BookText className="h-5 w-5" style={{ color: accent }} />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {course.title}
                        </span>
                        <span
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-transparent"
                          )}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3 — access customization (selected courses only) */}
        {step === 3 && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-6 py-4">
            <p className="text-xs text-muted-foreground">
              Expand courses, labs and modules and choose what this link opens
              or locks. Everything left on <strong>Default</strong> keeps its
              public behavior.
            </p>
            <AccessTree
              courses={scopedCourses}
              overrides={overrides}
              onChange={setOverride}
              defaultAllCollapsed
            />
            <AccessTreeLegend />
          </div>
        )}

        <DialogFooter className="border-t bg-muted/20 px-6 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Cancel
          </Button>
          {step > 1 && (
            <Button
              variant="outline"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="gap-1.5 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
          )}
          {step < 3 ? (
            <Button onClick={goNext} className="cursor-pointer">
              Next
            </Button>
          ) : (
            <Button onClick={create} disabled={saving} className="gap-2 cursor-pointer">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create endpoint
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Edit dialog: rename / re-date + per-course, per-lab & per-module access
//     overrides for ONLY the courses selected at creation (80vw × 80vh) ───
function EditEndpointDialog({
  open,
  endpoint,
  courses,
  coursesLoading,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  endpoint: EndpointAccess;
  courses: NestedCourses;
  coursesLoading: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(endpoint.name);
  const [expires, setExpires] = useState(() =>
    endpoint.expiresAt ? toLocalInputValue(new Date(endpoint.expiresAt)) : ""
  );
  const [expiryMode, setExpiryMode] = useState<"limited" | "never">(
    endpoint.expiresAt ? "limited" : "never"
  );
  const [overrides, setOverrides] = useState<EndpointOverrides>(() =>
    parseOverrides(endpoint.overrides)
  );
  const [saving, setSaving] = useState(false);

  // Re-hydrate the form every time the dialog opens so stale edits from a
  // previous session of the same endpoint never survive. Detected by
  // comparing renders (adjusting state during render) — no setState effect.
  const [prevOpen, setPrevOpen] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setName(endpoint.name);
      setExpires(
        endpoint.expiresAt ? toLocalInputValue(new Date(endpoint.expiresAt)) : ""
      );
      setExpiryMode(endpoint.expiresAt ? "limited" : "never");
      setOverrides(parseOverrides(endpoint.overrides));
      setSaving(false);
    }
  }

  // The access tree shows ONLY the courses selected for this link; a null
  // scope (legacy links) shows every course.
  const scope = useMemo(() => parseCourseIds(endpoint.courseIds), [endpoint.courseIds]);
  const scopedCourses: AccessTreeCourse[] = useMemo(
    () =>
      courses
        .filter((c) => scope === null || scope.includes(c.id))
        .map((c) => ({
          id: c.id,
          title: c.title,
          hidden: c.hidden,
          locked: c.locked,
          group: c.group
            ? { name: c.group.name, icon: c.group.icon, color: c.group.color }
            : null,
          labs: c.labs.map((l) => ({
            id: l.id,
            title: l.title,
            hidden: l.hidden,
            locked: l.locked,
            modules: (l.modules ?? []).map((m) => ({
              id: m.id,
              title: m.title,
              hidden: m.hidden,
              locked: m.locked,
            })),
          })),
        })),
    [courses, scope]
  );

  const setOverride = (id: string, value: AccessOverrideValue) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (value === "inherit") delete next[id];
      else next[id] = value;
      return next;
    });
  };

  const save = async () => {
    if (!name.trim()) {
      toast({ title: "Name is required", variant: "destructive" });
      return;
    }
    if (expiryMode === "limited" && (!expires || isNaN(new Date(expires).getTime()))) {
      toast({ title: "Pick a valid expiry date", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/endpoints/" + endpoint.id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          expiresAt:
            expiryMode === "never" ? null : new Date(expires).toISOString(),
          overrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      toast({ title: "Endpoint saved", description: "Access customization is live." });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={ENDPOINT_DIALOG_SIZE} showCloseButton={open}>
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Customize access — {endpoint.name}</DialogTitle>
        </DialogHeader>

        {/* Body: fixed form + scope chips on top, the accordion tree fills the rest */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Expiry</Label>
              <div className="mt-1.5 flex items-center gap-2">
                {(
                  [
                    { value: "limited", label: "Time limited" },
                    { value: "never", label: "Never expires" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setExpiryMode(opt.value)}
                    className={cn(
                      "cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition",
                      expiryMode === opt.value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {expiryMode === "limited" && (
                <Input
                  type="datetime-local"
                  value={expires}
                  onChange={(e) => setExpires(e.target.value)}
                  className="mt-2"
                />
              )}
            </div>
          </div>

          {/* Included courses (scope) — read-only summary chips */}
          <div className="rounded-lg border bg-muted/20 px-3 py-2">
            <p className="mb-1.5 text-xs font-semibold">
              Included courses ({scope === null ? "all" : scopedCourses.length})
            </p>
            {scope === null ? (
              <p className="text-[11px] text-muted-foreground">
                This legacy link includes <strong>all courses</strong>.
              </p>
            ) : scopedCourses.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                No courses included — this link shares nothing.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {scopedCourses.map((c) => {
                  const accent = c.group?.color ?? "#0d9488";
                  return (
                    <span
                      key={c.id}
                      className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="truncate">{c.title}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Courses & labs access through this link — accordion tree */}
          <div className="flex min-h-0 flex-1 flex-col rounded-lg border">
            <p className="border-b bg-muted/40 px-3 py-2 text-xs font-semibold">
              Courses &amp; labs access through this link
            </p>
            <div className="flex min-h-0 flex-1 flex-col p-3">
              {coursesLoading ? (
                <div className="space-y-2">
                  {[...Array(3)].map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : (
                <AccessTree
                  courses={scopedCourses}
                  overrides={overrides}
                  onChange={setOverride}
                />
              )}
            </div>
            <AccessTreeLegend />
          </div>
        </div>

        <DialogFooter className="border-t bg-muted/20 px-6 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Cancel
          </Button>
          <Button onClick={save} disabled={saving} className="gap-2 cursor-pointer">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save endpoint
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
