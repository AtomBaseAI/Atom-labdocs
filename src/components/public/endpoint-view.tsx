"use client";

// ─── Endpoint Access viewer (public share-link page) ───
// Rendered at /access/<token>. Lets a holder browse courses → labs → modules
// → slides through the endpoint's overrides: anything marked "open" in the
// admin's Endpoint Access setup is visible and openable here even when it is
// publicly hidden or locked. Nothing else differs from the normal public
// browsing experience — this page intentionally reuses the SAME card, slide
// viewer, breadcrumbs, empty states and search/filter toolbar as the home
// public view (via components/public/public-ui).

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { SlideViewer } from "@/components/lab/slide-viewer";
import {
  Breadcrumbs,
  CourseCard,
  EmptyState,
  LabCard,
  ModuleCard,
  SearchFilterToolbar,
  type FilterGroup,
} from "@/components/public/public-ui";
import type { LabLinkType, Module, Step } from "@/lib/types";
import { DEFAULT_ACCENT, hasOverviewSlide } from "@/lib/types";
import {
  FlaskConical,
  Layers,
  BookText,
  BookOpen,
  Link2,
  Clock,
  Ban,
} from "lucide-react";

// Tree returned by GET /api/access/[token] (trimmed shapes + resolved flags).
type EndpointTreeCourse = {
  id: string;
  title: string;
  icon: string | null;
  color: string | null;
  locked: boolean;
  group: { name: string; icon: string | null; color: string | null } | null;
  labs: EndpointTreeLab[];
};
type EndpointTreeLab = {
  id: string;
  title: string;
  locked: boolean;
  linkType: LabLinkType;
  linkUrl: string | null;
  modules: EndpointTreeModule[];
};
type EndpointTreeModule = {
  id: string;
  title: string;
  locked: boolean;
  stepCount: number;
  overview: string | null;
  flowHidden: boolean;
  outputHidden: boolean;
  explanationHidden: boolean;
};

type TreeResponse = {
  valid: boolean;
  reason?: "not_found" | "inactive" | "expired";
  endpoint?: { name: string; expiresAt: string | null };
  courses?: EndpointTreeCourse[];
};

// Module detail returned by GET /api/access/[token]/module/[moduleId].
type EndpointModuleDetail = Module & {
  steps: Step[];
  courseTitle: string;
  labTitle: string;
  accent?: string;
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to load");
  return res.json();
}

export function EndpointView({ token }: { token: string }) {
  const treeQuery = useQuery({
    queryKey: ["endpoint-access", token],
    queryFn: () => fetchJson<TreeResponse>("/api/access/" + token),
    retry: false,
  });

  // Browsing position inside the endpoint tree (local state — the share URL
  // itself is the addressable resource).
  const [courseId, setCourseId] = useState<string | null>(null);
  const [labId, setLabId] = useState<string | null>(null);
  const [moduleId, setModuleId] = useState<string | null>(null);

  // Root course list search + group filters — same options as the home view.
  const [search, setSearch] = useState("");
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(
    new Set(),
  );

  const toggleGroup = (id: string) =>
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const clearFilters = () => {
    setSearch("");
    setSelectedGroupIds(new Set());
  };

  const courses = treeQuery.data?.courses ?? [];
  const course = courses.find((c) => c.id === courseId) ?? null;
  const lab = course?.labs.find((l) => l.id === labId) ?? null;

  // Filter groups built from the courses included in this share link. The
  // endpoint tree's groups carry no id, so the group name is the stable key.
  const filterGroups: FilterGroup[] = useMemo(() => {
    const byName = new Map<string, FilterGroup>();
    for (const c of courses) {
      const name = c.group?.name;
      if (!name) continue;
      const existing = byName.get(name);
      if (existing) existing.count += 1;
      else
        byName.set(name, {
          id: name,
          name,
          icon: c.group?.icon ?? null,
          color: c.group?.color ?? null,
          count: 1,
        });
    }
    return [...byName.values()];
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const matchesSearch = !q || c.title.toLowerCase().includes(q);
      const matchesGroup =
        selectedGroupIds.size === 0 ||
        (!!c.group?.name && selectedGroupIds.has(c.group.name));
      return matchesSearch && matchesGroup;
    });
  }, [courses, search, selectedGroupIds]);

  const moduleDetailQuery = useQuery({
    queryKey: ["endpoint-module", token, moduleId],
    queryFn: () =>
      fetchJson<EndpointModuleDetail>(`/api/access/${token}/module/${moduleId}`),
    enabled: !!moduleId,
  });

  // Accent color: the course group's color (same rule as the public view).
  const accentOf = (c: EndpointTreeCourse | null): string =>
    c?.group?.color ?? c?.color ?? DEFAULT_ACCENT;

  // With fine-grained endpoint overrides a locked course or lab stays
  // navigable when it contains at least one unlocked module further down
  // (e.g. a single module forced open inside a locked course) — otherwise
  // holders could never reach the very nodes the admin opened.
  const labNavigable = (l: EndpointTreeLab): boolean =>
    !l.locked || l.modules.some((m) => !m.locked);
  const courseNavigable = (c: EndpointTreeCourse): boolean =>
    !c.locked || c.labs.some(labNavigable);

  const groupCrumb = (
    group?: EndpointTreeCourse["group"],
  ): { label: string; onClick?: () => void }[] =>
    group ? [{ label: group.name, onClick: () => setCourseId(null) }] : [];

  // ── Invalid link states ──
  if (treeQuery.data && !treeQuery.data.valid) {
    const reason = treeQuery.data.reason;
    const meta = {
      not_found: {
        icon: Ban,
        title: "Link not found",
        description: "This access link doesn't exist or was deleted by the administrator.",
      },
      inactive: {
        icon: Ban,
        title: "Link disabled",
        description: "This access link has been disabled by the administrator.",
      },
      expired: {
        icon: Clock,
        title: "Link expired",
        description: `This access link expired on ${
          treeQuery.data.endpoint?.expiresAt
            ? new Date(treeQuery.data.endpoint.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
            : "its expiry date"
        }. Ask your administrator for a new one.`,
      },
    }[reason ?? "not_found"];
    const Icon = meta.icon;
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-20 text-center md:px-6">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
          <Icon className="h-7 w-7 text-muted-foreground" />
        </div>
        <h1 className="text-lg font-semibold">{meta.title}</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{meta.description}</p>
      </div>
    );
  }

  // ── Module slides view ──
  if (moduleId && moduleDetailQuery.data) {
    const detail = moduleDetailQuery.data;
    return (
      <div className="space-y-4 px-4 py-6 md:px-6 md:py-8">
        <Breadcrumbs
          items={[
            { label: "Courses", onClick: () => setModuleId(null) },
            ...groupCrumb(course?.group),
            ...(course ? [{ label: course.title, onClick: () => setModuleId(null) }] : []),
            ...(lab ? [{ label: lab.title, onClick: () => setModuleId(null) }] : []),
            { label: detail.title },
          ]}
        />
        <SlideViewer
          module={detail}
          courseTitle={detail.courseTitle}
          labTitle={detail.labTitle}
          accent={detail.accent ?? accentOf(course)}
        />
      </div>
    );
  }
  if (moduleId && moduleDetailQuery.isLoading) {
    return <Skeleton className="h-[600px] w-full rounded-2xl" />;
  }

  // ── Module list within a lab ──
  if (labId && lab) {
    return (
      <div className="space-y-6 px-4 py-6 md:px-6 md:py-8">
        <Breadcrumbs
          items={[
            { label: "Courses", onClick: () => setLabId(null) },
            ...groupCrumb(course?.group),
            ...(course ? [{ label: course.title, onClick: () => setLabId(null) }] : []),
            { label: lab.title },
          ]}
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: accentOf(course) }}>
            {lab.title}
          </h1>
        </div>
        {lab.modules.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No modules"
            description="This lab has no modules available through this link."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {lab.modules.map((m, i) => (
              <ModuleCard
                key={m.id}
                title={m.title}
                index={i}
                accent={accentOf(course)}
                group={course?.group ?? null}
                slideCount={
                  m.stepCount +
                  (m.explanationHidden ? 0 : 1) +
                  (hasOverviewSlide(m) ? 1 : 0) +
                  (m.outputHidden ? 0 : 1)
                }
                locked={m.locked}
                onClick={() => setModuleId(m.id)}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Lab list within a course ──
  if (courseId && course) {
    return (
      <div className="space-y-6 px-4 py-6 md:px-6 md:py-8">
        <Breadcrumbs
          items={[
            { label: "Courses", onClick: () => setCourseId(null) },
            ...groupCrumb(course.group),
            { label: course.title },
          ]}
        />
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-xl text-2xl"
            style={{ background: accentOf(course) + "22" }}
          >
            <BookText className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{course.title}</h1>
        </div>
        {course.labs.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="No labs"
            description="This course has no labs available through this link."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {course.labs.map((l) => (
              <LabCard
                key={l.id}
                title={l.title}
                accent={accentOf(course)}
                group={course.group}
                moduleCount={l.modules.length}
                locked={!labNavigable(l)}
                linkType={l.linkType}
                linkUrl={l.linkUrl}
                onClick={() => setLabId(l.id)}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Root: endpoint banner + search/filter + course grid (home layout) ──
  return (
    <div className="space-y-6 px-4 py-6 md:px-6 md:py-8">
      {treeQuery.data?.endpoint && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
              <Link2 className="h-5 w-5 text-primary" />
            </span>
            <div>
              <p className="text-sm font-semibold">{treeQuery.data.endpoint.name}</p>
              <p className="text-xs text-muted-foreground">
                Shared access link ·{" "}
                {treeQuery.data.endpoint.expiresAt
                  ? `valid until ${new Date(treeQuery.data.endpoint.expiresAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}`
                  : "never expires"}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium">
            <BookOpen className="h-3.5 w-3.5" /> Shared library
          </div>
        </div>
      )}

      {treeQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="Nothing shared yet"
          description="This access link doesn't include any courses. Ask the administrator to customize its access."
        />
      ) : (
        <>
          {/* Same search + group filter options as the home course list */}
          <SearchFilterToolbar
            search={search}
            onSearchChange={setSearch}
            groups={filterGroups}
            selectedGroupIds={selectedGroupIds}
            onToggleGroup={toggleGroup}
            onClear={clearFilters}
            resultCount={filteredCourses.length}
            totalCount={courses.length}
          />

          {filteredCourses.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredCourses.map((c) => (
                <CourseCard
                  key={c.id}
                  title={c.title}
                  icon={c.icon}
                  accent={accentOf(c)}
                  group={c.group}
                  labCount={c.labs.length}
                  locked={!courseNavigable(c)}
                  onClick={() => setCourseId(c.id)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No matching courses active"
              description="Try a different search term or clear the group filters to see everything this link includes."
              action={{ label: "Clear filters", onClick: clearFilters }}
            />
          )}
        </>
      )}
    </div>
  );
}
