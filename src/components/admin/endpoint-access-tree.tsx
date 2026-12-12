"use client";

// ─── Endpoint Access tree (admin) ───
// The "Courses & labs access through this link" panel shared by the create
// wizard and the edit dialog. Courses, labs and modules are nested
// accordions (Radix Collapsible) that shrink/expand independently, and every
// row — course, lab or module — carries a Default / Open / Locked segmented
// control. The most specific override wins downstream (module > lab >
// course), so a single module can be opened inside a locked course.

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { EndpointOverrides } from "@/lib/types";
import { ChevronRight, EyeOff, Lock, Layers } from "lucide-react";
import { cn } from "@/lib/utils";

// Tree shapes (trimmed courses response from /api/courses?withNested=1&admin=1).
export type AccessTreeModule = {
  id: string;
  title: string;
  hidden: boolean;
  locked: boolean;
};
export type AccessTreeLab = {
  id: string;
  title: string;
  hidden: boolean;
  locked: boolean;
  modules: AccessTreeModule[];
};
export type AccessTreeCourse = {
  id: string;
  title: string;
  hidden: boolean;
  locked: boolean;
  group?: { name: string; icon: string | null; color: string | null } | null;
  labs: AccessTreeLab[];
};

// The three access states a node can have through this endpoint, rendered
// as an inline segmented control (no portal → no popover glitches inside
// the scrollable dialog body).
export const ACCESS_OPTIONS: {
  value: "inherit" | "open" | "lock";
  label: string;
  activeClass: string;
}[] = [
  { value: "inherit", label: "Default", activeClass: "bg-background text-foreground shadow-sm" },
  { value: "open", label: "Open", activeClass: "bg-emerald-600 text-white shadow-sm" },
  { value: "lock", label: "Locked", activeClass: "bg-amber-600 text-white shadow-sm" },
];

export type AccessOverrideValue = "inherit" | "open" | "lock";

function SegmentedAccess({
  value,
  onChange,
  label,
}: {
  value: AccessOverrideValue;
  onChange: (v: AccessOverrideValue) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={`Access for ${label}`}
      className="flex shrink-0 items-center gap-0.5 rounded-md border bg-muted/50 p-0.5"
    >
      {ACCESS_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={cn(
            "cursor-pointer rounded-[5px] px-2.5 py-1 text-[11px] font-medium transition",
            value === opt.value
              ? opt.activeClass
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function NodeFlags({ hidden, locked }: { hidden: boolean; locked: boolean }) {
  return (
    <>
      {hidden && (
        <Badge variant="secondary" className="gap-1 text-[9px] uppercase">
          <EyeOff className="h-2.5 w-2.5" /> Hidden
        </Badge>
      )}
      {locked && (
        <Badge variant="secondary" className="gap-1 text-[9px] uppercase">
          <Lock className="h-2.5 w-2.5" /> Locked
        </Badge>
      )}
    </>
  );
}

function ToggleChevron({ open }: { open: boolean }) {
  return (
    <ChevronRight
      className={cn(
        "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
        open && "rotate-90"
      )}
    />
  );
}

type Props = {
  courses: AccessTreeCourse[];
  overrides: EndpointOverrides;
  onChange: (id: string, value: AccessOverrideValue) => void;
  // true in the create wizard: everything starts collapsed, admins expand
  // only what they want to touch.
  defaultAllCollapsed?: boolean;
};

export function AccessTree({ courses, overrides, onChange, defaultAllCollapsed }: Props) {
  // Controlled open state so Expand all / Collapse all work (accordion
  // behavior with multiple open sections allowed).
  const [openIds, setOpenIds] = useState<Set<string>>(() => {
    if (defaultAllCollapsed) return new Set();
    // Legacy default: courses expanded one level (labs visible, modules not).
    return new Set(courses.map((c) => `course:${c.id}`));
  });

  const toggle = (key: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const expandAll = () => {
    const all = new Set<string>();
    for (const c of courses) {
      all.add(`course:${c.id}`);
      for (const l of c.labs) all.add(`lab:${l.id}`);
    }
    setOpenIds(all);
  };
  const collapseAll = () => setOpenIds(new Set());

  const val = (id: string): AccessOverrideValue => overrides[id] ?? "inherit";

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <Layers className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          No courses to show. Go back and select at least one course.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Expand / collapse all */}
      <div className="flex items-center justify-end gap-1 pb-2">
        <button
          type="button"
          onClick={expandAll}
          className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          Expand all
        </button>
        <span className="text-[11px] text-muted-foreground">·</span>
        <button
          type="button"
          onClick={collapseAll}
          className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          Collapse all
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {courses.map((course) => {
          const courseOpen = openIds.has(`course:${course.id}`);
          const courseOverrideCount =
            course.labs.reduce((n, l) => n + l.modules.filter((m) => overrides[m.id]).length, 0) +
            course.labs.filter((l) => overrides[l.id]).length +
            (overrides[course.id] ? 1 : 0);
          return (
            <Collapsible
              key={course.id}
              open={courseOpen}
              onOpenChange={() => toggle(`course:${course.id}`)}
            >
              <div className="overflow-hidden rounded-lg border bg-background">
                {/* Course row */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        aria-label={courseOpen ? "Collapse course" : "Expand course"}
                        className="flex cursor-pointer items-center rounded-md p-1 transition hover:bg-muted"
                      >
                        <ToggleChevron open={courseOpen} />
                      </button>
                    </CollapsibleTrigger>
                    <span className="truncate text-sm font-semibold">{course.title}</span>
                    <NodeFlags hidden={course.hidden} locked={course.locked} />
                    {courseOverrideCount > 0 && (
                      <Badge
                        variant="secondary"
                        className="shrink-0 text-[9px] uppercase"
                      >
                        {courseOverrideCount} override{courseOverrideCount > 1 ? "s" : ""}
                      </Badge>
                    )}
                  </div>
                  <SegmentedAccess
                    value={val(course.id)}
                    onChange={(v) => onChange(course.id, v)}
                    label={course.title}
                  />
                </div>

                {/* Labs + modules */}
                <CollapsibleContent>
                  <div className="ml-6 space-y-1.5 border-t p-2">
                    {course.labs.length === 0 && (
                      <p className="py-1 text-[11px] text-muted-foreground">No labs</p>
                    )}
                    {course.labs.map((lab) => {
                      const labOpen = openIds.has(`lab:${lab.id}`);
                      return (
                        <Collapsible
                          key={lab.id}
                          open={labOpen}
                          onOpenChange={() => toggle(`lab:${lab.id}`)}
                        >
                          <div className="overflow-hidden rounded-md border bg-muted/20">
                            {/* Lab row */}
                            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <CollapsibleTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label={labOpen ? "Collapse lab" : "Expand lab"}
                                    className="flex cursor-pointer items-center rounded-md p-0.5 transition hover:bg-muted"
                                  >
                                    <ToggleChevron open={labOpen} />
                                  </button>
                                </CollapsibleTrigger>
                                <span className="truncate text-sm">{lab.title}</span>
                                <NodeFlags hidden={lab.hidden} locked={lab.locked} />
                              </div>
                              <SegmentedAccess
                                value={val(lab.id)}
                                onChange={(v) => onChange(lab.id, v)}
                                label={lab.title}
                              />
                            </div>

                            {/* Module leaf rows */}
                            <CollapsibleContent>
                              <div className="ml-6 space-y-1 border-t p-2">
                                {lab.modules.length === 0 && (
                                  <p className="py-1 text-[11px] text-muted-foreground">
                                    No modules
                                  </p>
                                )}
                                {lab.modules.map((mod) => (
                                  <div
                                    key={mod.id}
                                    className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5"
                                  >
                                    <span className="flex min-w-0 items-center gap-2 text-sm">
                                      <span className="truncate">{mod.title}</span>
                                      <NodeFlags hidden={mod.hidden} locked={mod.locked} />
                                    </span>
                                    <SegmentedAccess
                                      value={val(mod.id)}
                                      onChange={(v) => onChange(mod.id, v)}
                                      label={mod.title}
                                    />
                                  </div>
                                ))}
                              </div>
                            </CollapsibleContent>
                          </div>
                        </Collapsible>
                      );
                    })}
                  </div>
                </CollapsibleContent>
              </div>
            </Collapsible>
          );
        })}
      </div>
    </div>
  );
}

// Legend explaining the three states — shown under the tree in both dialogs
// and in the educator dashboard.
export function AccessTreeLegend() {
  return (
    <p className="border-t bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
      Links are grants: publicly <strong>locked</strong> content opens through
      the link by default, while publicly <strong>hidden</strong> content stays
      hidden. <strong>Default</strong> keeps that behavior · <strong>Open</strong>{" "}
      exposes the node and everything inside it, even if publicly hidden ·{" "}
      <strong>Locked</strong> shows it but blocks access. The most specific
      choice wins — a module can be opened inside a locked lab or course.
    </p>
  );
}
