"use client";

// ─── Educator dashboard ───
// What educators (role "educator") see in Admin mode. Their whole surface:
//   • My Endpoints — each assigned endpoint rendered SEPARATELY (never merged
//     with other endpoints): a course-card grid plus the course → lab →
//     module accordion tree where they manage Default/Open/Locked (show/hide
//     + lock) per node and save. They cannot rename, re-date, re-scope,
//     disable or delete endpoints, and never touch course/lab/module content
//     itself — the API enforces this, the UI only exposes overrides.
//   • My Account — the same closed-accordion self-service as admins.

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { EndpointAccess } from "@/lib/types";
import { parseOverrides, parseCourseIds } from "@/lib/endpoint-access";
import {
  AccessTree,
  type AccessOverrideValue,
  type AccessTreeCourse,
} from "@/components/admin/endpoint-access-tree";
import { MyAccountSection } from "@/components/admin/user-management-section";
import {
  Link2,
  Copy,
  ExternalLink,
  ChevronRight,
  GraduationCap,
  BookText,
  Save,
  Loader2,
  EyeOff,
  Lock,
  LinkIcon,
  BookOpen,
} from "lucide-react";

// Shape returned by GET /api/educator/endpoints.
type EducatorEndpoint = {
  id: string;
  name: string;
  token: string;
  expiresAt: string | null;
  active: boolean;
  overrides: string;
  courseIds: string | null;
};

// Shape returned by GET /api/educator/endpoints/[id]/tree.
type EducatorTree = {
  endpoint: EducatorEndpoint;
  courses: (AccessTreeCourse & { icon?: string | null })[];
};

function formatExpiry(iso: string | null): string {
  if (!iso) return "Never expires";
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function EducatorView() {
  const { data: session } = useSession();
  const me = session?.user as { email?: string; name?: string } | undefined;

  const endpointsQuery = useQuery({
    queryKey: ["educator-endpoints"],
    queryFn: () =>
      fetch("/api/educator/endpoints").then((r) => {
        if (!r.ok) throw new Error("Failed to load");
        return r.json() as Promise<EducatorEndpoint[]>;
      }),
  });

  const endpoints = endpointsQuery.data ?? [];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      {/* Welcome header */}
      <div className="rounded-2xl border bg-card px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
            <GraduationCap className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold tracking-tight">Educator Dashboard</h1>
            <p className="text-xs text-muted-foreground">
              {me?.email ?? "Signed in"} · manage lock settings inside your assigned
              endpoints — course content itself can only be changed by admins.
            </p>
          </div>
        </div>
      </div>

      {/* My endpoints — one separate section per assigned endpoint */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <LinkIcon className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">My Endpoints</h2>
          <span className="text-xs text-muted-foreground">
            ({endpointsQuery.isLoading ? "…" : endpoints.length})
          </span>
        </div>

        {endpointsQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : endpoints.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-12 text-center">
            <BookOpen className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">No endpoints assigned</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Ask an administrator to create endpoint links and assign them to
              your account — they will appear here.
            </p>
          </div>
        ) : (
          endpoints.map((ep) => <EducatorEndpointCard key={ep.id} ep={ep} />)
        )}
      </div>

      {/* My Account — same closed accordion as in the admin panel */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold">My Account</h2>
        <MyAccountSection />
      </div>
    </div>
  );
}

// One assigned endpoint: collapsed by default; expanding loads its scoped
// tree, shows course cards + the access accordion tree, and lets the
// educator save open/lock overrides.
function EducatorEndpointCard({ ep }: { ep: EducatorEndpoint }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const expired = !!ep.expiresAt && new Date(ep.expiresAt).getTime() <= Date.now();
  const scopeCount = parseCourseIds(ep.courseIds);

  const treeQuery = useQuery({
    queryKey: ["educator-tree", ep.id],
    queryFn: () =>
      fetch(`/api/educator/endpoints/${ep.id}/tree`).then((r) => {
        if (!r.ok) throw new Error("Failed to load");
        return r.json() as Promise<EducatorTree>;
      }),
    enabled: open, // lazy: only fetch when the section is expanded
  });

  // Override state, hydrated from the endpoint row the moment data arrives.
  const [overrides, setOverrides] = useState({});
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  if (treeQuery.data && hydratedId !== treeQuery.data.endpoint.id) {
    setHydratedId(treeQuery.data.endpoint.id);
    setOverrides(parseOverrides(treeQuery.data.endpoint.overrides));
  }

  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/endpoints/" + ep.id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ overrides }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      toast({ title: "Access saved", description: "The link's lock settings are live." });
      qc.invalidateQueries({ queryKey: ["educator-tree", ep.id] });
      qc.invalidateQueries({ queryKey: ["educator-endpoints"] });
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

  const copyLink = async () => {
    const url = `${window.location.origin}/access/${ep.token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied", description: url });
    } catch {
      toast({ title: "Copy failed", description: url, variant: "destructive" });
    }
  };

  const setOverride = (id: string, value: AccessOverrideValue) => {
    setOverrides((prev) => {
      const next = { ...prev } as Record<string, "open" | "lock">;
      if (value === "inherit") delete next[id];
      else next[id] = value;
      return next;
    });
  };

  // Keep every endpoint's tree separate — courses come from THIS endpoint's
  // scope only, mapped straight into the shared access tree shape.
  const treeCourses: (AccessTreeCourse & { icon?: string | null })[] =
    treeQuery.data?.courses.map((c) => ({
      id: c.id,
      title: c.title,
      hidden: c.hidden,
      locked: c.locked,
      icon: c.icon ?? null,
      group: c.group ?? null,
      labs: c.labs,
    })) ?? [];

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="overflow-hidden rounded-lg border bg-card">
        {/* Endpoint header */}
        <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? "Collapse endpoint" : "Expand endpoint"}
              className="flex cursor-pointer items-center rounded-md p-1 transition hover:bg-muted"
            >
              <ChevronRight
                className={cn(
                  "h-4 w-4 text-muted-foreground transition-transform",
                  open && "rotate-90"
                )}
              />
            </button>
          </CollapsibleTrigger>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-primary/10">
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
              {!ep.expiresAt && (
                <Badge variant="outline" className="text-[9px] uppercase">
                  Never expires
                </Badge>
              )}
              <Badge variant="outline" className="text-[9px] uppercase">
                {scopeCount === null
                  ? "All courses"
                  : `${scopeCount.length} course${scopeCount.length === 1 ? "" : "s"}`}
              </Badge>
            </p>
            <p className="truncate text-xs text-muted-foreground">
              /access/{ep.token} · {formatExpiry(ep.expiresAt)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={copyLink}
            >
              <Copy className="h-3.5 w-3.5" /> Copy link
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              title="Open link"
              onClick={() => window.open(`/access/${ep.token}`, "_blank")}
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Endpoint body: course cards + access tree (separate per endpoint) */}
        <CollapsibleContent>
          <div className="space-y-4 border-t p-3">
            {treeQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
              </div>
            ) : treeQuery.isError ? (
              <p className="py-2 text-sm text-destructive">
                Failed to load this endpoint&apos;s content.
              </p>
            ) : (
              <>
                {/* Course cards (title + public flags) for THIS endpoint */}
                <div>
                  <p className="mb-2 text-xs font-semibold">
                    Courses ({treeCourses.length})
                  </p>
                  {treeCourses.length === 0 ? (
                    <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                      This link includes no courses.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {treeCourses.map((course) => {
                        const accent = course.group?.color ?? "#0d9488";
                        return (
                          <div
                            key={course.id}
                            className="flex items-center gap-3 rounded-xl border bg-background p-3"
                          >
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg"
                              style={{ background: accent + "22" }}
                            >
                              {course.icon ? (
                                <span className="leading-none">{course.icon}</span>
                              ) : course.group?.icon ? (
                                <span className="leading-none">{course.group.icon}</span>
                              ) : (
                                <BookText className="h-5 w-5" style={{ color: accent }} />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">
                                {course.title}
                              </span>
                              <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                                {course.hidden && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <EyeOff className="h-3 w-3" /> hidden
                                  </span>
                                )}
                                {course.locked && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Lock className="h-3 w-3" /> locked
                                  </span>
                                )}
                                {!course.hidden && !course.locked && "public"}
                                {" · "}
                                {course.labs.length} lab
                                {course.labs.length === 1 ? "" : "s"}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Access tree — manage show/hide + lock per node */}
                <div className="flex min-h-0 flex-col rounded-lg border">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                    <p className="text-xs font-semibold">
                      Courses &amp; labs access through this link
                    </p>
                    <Button
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={save}
                      disabled={saving}
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save access
                    </Button>
                  </div>
                  <div className="flex min-h-0 flex-col p-3">
                    <AccessTree
                      courses={treeCourses}
                      overrides={overrides as Record<string, "open" | "lock">}
                      onChange={setOverride}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
