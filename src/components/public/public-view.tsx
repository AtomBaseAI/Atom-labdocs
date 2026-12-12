"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicNav } from "@/hooks/use-public-nav";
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
import type { Course, CourseGroup, Lab, Module, Step } from "@/lib/types";
import { DEFAULT_ACCENT, courseAccent, hasOverviewSlide } from "@/lib/types";
import { BookOpen, BookText, FlaskConical, Layers, Search } from "lucide-react";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to load");
  return res.json();
}

export function PublicView() {
  const nav = usePublicNav();

  const coursesQuery = useQuery({
    queryKey: ["courses"],
    queryFn: () => fetchJson<Course[]>("/api/courses"),
  });

  const courseQuery = useQuery({
    queryKey: ["course", nav.selectedCourseId],
    queryFn: () =>
      fetchJson<Course & { labs: Lab[] }>(
        "/api/courses/" + nav.selectedCourseId,
      ),
    enabled: !!nav.selectedCourseId,
  });

  const labQuery = useQuery({
    queryKey: ["lab", nav.selectedLabId],
    queryFn: () =>
      fetchJson<Lab & { course: Course; modules: Module[] }>(
        "/api/labs/" + nav.selectedLabId,
      ),
    enabled: !!nav.selectedLabId,
  });

  const moduleQuery = useQuery({
    queryKey: ["module", nav.selectedModuleId],
    queryFn: () =>
      fetchJson<Module & { lab: Lab & { course: Course }; steps: Step[] }>(
        "/api/modules/" + nav.selectedModuleId,
      ),
    enabled: !!nav.selectedModuleId,
  });

  // ---- Root course list: search + course-group badge filters ----
  const groupsQuery = useQuery({
    queryKey: ["course-groups"],
    queryFn: () =>
      fetchJson<(CourseGroup & { _count: { courses: number } })[]>(
        "/api/course-groups",
      ),
  });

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

  // Filter the full course list by the search term and selected group badges.
  const filteredCourses = useMemo(() => {
    if (!coursesQuery.data) return [];
    const q = search.trim().toLowerCase();
    return coursesQuery.data.filter((c) => {
      const matchesSearch = !q || c.title.toLowerCase().includes(q);
      const matchesGroup =
        selectedGroupIds.size === 0 ||
        (!!c.groupId && selectedGroupIds.has(c.groupId));
      return matchesSearch && matchesGroup;
    });
  }, [coursesQuery.data, search, selectedGroupIds]);

  const filterGroups: FilterGroup[] = useMemo(
    () =>
      (groupsQuery.data ?? []).map((g) => ({
        id: g.id,
        name: g.name,
        icon: g.icon,
        color: g.color,
        count: g._count.courses,
      })),
    [groupsQuery.data],
  );

  // Build a "group" crumb that sits between "Courses" and the course name.
  // Clicking it returns to the full course list (no group-filtered view exists).
  const groupCrumb = (
    group?: CourseGroup | null,
  ): { label: string; onClick: () => void }[] =>
    group ? [{ label: group.name, onClick: nav.goRoot }] : [];

  // Module presentation view
  if (nav.selectedModuleId && moduleQuery.data) {
    return (
      <div className="space-y-4">
        <Breadcrumbs
          items={[
            { label: "Courses", onClick: nav.goRoot },
            ...groupCrumb(moduleQuery.data.lab.course.group),
            ...(moduleQuery.data.lab.course
              ? [
                  {
                    label: moduleQuery.data.lab.course.title,
                    onClick: () =>
                      nav.goToCourseFromModule(moduleQuery.data.lab.course.id),
                  },
                ]
              : []),
            {
              label: moduleQuery.data.lab.title,
              onClick: () => nav.goToLabFromModule(moduleQuery.data.lab.id),
            },
            { label: moduleQuery.data.title },
          ]}
        />
        <SlideViewer
          module={moduleQuery.data}
          courseTitle={moduleQuery.data.lab.course.title}
          labTitle={moduleQuery.data.lab.title}
          accent={courseAccent(moduleQuery.data.lab.course)}
        />
      </div>
    );
  }

  if (nav.selectedModuleId && moduleQuery.isLoading) {
    return <Skeleton className="h-[600px] w-full rounded-2xl" />;
  }

  // Module list within a lab
  if (nav.selectedLabId && labQuery.data) {
    return (
      <div className="space-y-6">
        <Breadcrumbs
          items={[
            { label: "Courses", onClick: nav.goRoot },
            ...groupCrumb(labQuery.data.course.group),
            ...(labQuery.data.course
              ? [
                  {
                    label: labQuery.data.course.title,
                    onClick: () =>
                      nav.goToCourseFromModule(labQuery.data.course.id),
                  },
                ]
              : []),
            { label: labQuery.data.title },
          ]}
        />
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{ color: courseAccent(labQuery.data.course) }}
          >
            {labQuery.data.title}
          </h1>
        </div>
        {labQuery.data.modules.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No modules yet"
            description="This lab has no modules. Ask an admin to add some."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {labQuery.data.modules.map((m, i) => (
              <ModuleCard
                key={m.id}
                title={m.title}
                index={i}
                accent={courseAccent(labQuery.data.course)}
                group={labQuery.data.course.group}
                slideCount={
                  (m._count?.steps ?? 0) +
                  (m.explanationHidden ? 0 : 1) +
                  (hasOverviewSlide(m) ? 1 : 0) +
                  (m.outputHidden ? 0 : 1)
                }
                locked={m.locked}
                onClick={() => nav.goToModule(m.id)}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (nav.selectedLabId && labQuery.isLoading) {
    return <Skeleton className="h-40 w-full rounded-2xl" />;
  }

  // Lab list within a course
  if (nav.selectedCourseId && courseQuery.data) {
    return (
      <div className="space-y-6">
        <Breadcrumbs
          items={[
            { label: "Courses", onClick: nav.goRoot },
            ...groupCrumb(courseQuery.data.group),
            { label: courseQuery.data.title },
          ]}
        />
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-xl text-2xl"
            style={{ background: courseAccent(courseQuery.data) + "22" }}
          >
            <BookText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {courseQuery.data.title}
            </h1>
          </div>
        </div>
        {courseQuery.data.labs.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="No labs yet"
            description="This course has no labs."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {courseQuery.data.labs.map((lab) => (
              <LabCard
                key={lab.id}
                title={lab.title}
                accent={courseAccent(courseQuery.data)}
                group={courseQuery.data.group}
                moduleCount={lab._count?.modules ?? 0}
                locked={lab.locked}
                linkType={lab.linkType}
                linkUrl={lab.linkUrl}
                onClick={() => nav.goToLab(lab.id)}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (nav.selectedCourseId && courseQuery.isLoading) {
    return <Skeleton className="h-40 w-full rounded-2xl" />;
  }

  // Course list (root)
  const hasCourses = !!coursesQuery.data && coursesQuery.data.length > 0;
  const hasActiveFilters = search.trim() !== "" || selectedGroupIds.size > 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium">
          <BookOpen className="h-3.5 w-3.5" /> Public Library
        </div>
      </div>

      {/* Search + course-group filter toolbar */}
      {!coursesQuery.isLoading && hasCourses && (
        <SearchFilterToolbar
          search={search}
          onSearchChange={setSearch}
          groups={filterGroups}
          selectedGroupIds={selectedGroupIds}
          onToggleGroup={toggleGroup}
          onClear={clearFilters}
          resultCount={filteredCourses.length}
          totalCount={coursesQuery.data!.length}
        />
      )}

      {coursesQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      ) : hasCourses ? (
        filteredCourses.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredCourses.map((course) => (
              <CourseCard
                key={course.id}
                title={course.title}
                icon={course.icon}
                accent={courseAccent(course)}
                group={course.group}
                labCount={course._count?.labs ?? 0}
                locked={course.locked}
                onClick={() => nav.goToCourse(course.id)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Search}
            title="No matching courses active"
            description="Try a different search term or clear the group filters to see everything or contact administrator to request access."
            action={
              hasActiveFilters
                ? { label: "Clear filters", onClick: clearFilters }
                : undefined
            }
          />
        )
      ) : (
        <EmptyState
          icon={BookOpen}
          title="No courses yet"
          description="Switch to the Admin panel to create your first course and start documenting labs."
        />
      )}
    </div>
  );
}
