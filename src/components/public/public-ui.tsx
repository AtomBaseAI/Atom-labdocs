"use client";

// ─── Shared public browsing UI ───
// One source of truth for the cards, breadcrumbs, empty states and the
// search/filter toolbar used by BOTH the home public view and the
// /access/<token> endpoint share-link page, so a share link looks and
// behaves exactly like the home experience (same glass cards with the
// hover "moving border" blob, same slide viewer, same filter options).
//
// The card structure is an OUTER bordered container with an INNER glass
// face inset by a small gap. The hover "moving border" blob lives in that
// gap (behind the inner face), so its colored glow only traces the card
// edges on hover instead of bleeding through the middle.
// (Design outline adapted from Uiverse.io / dylanharriscameron.)

import type { LabLinkType } from "@/lib/types";
import { DEFAULT_ACCENT } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  ChevronRight,
  FlaskConical,
  Presentation,
  BookOpen,
  ListOrdered,
  Play as PlayIcon,
  FileArchive,
  Globe as GlobeIcon,
  Lock,
  Search,
  X,
  SlidersHorizontal,
  BookText,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const CARD_OUTER =
  "group relative cursor-pointer overflow-hidden border border-black/10 shadow-lg shadow-black/5 transition-all hover:shadow-xl hover:-translate-y-0.5 dark:border-white/10";

export const GLASS_FACE =
  "relative z-10 m-[5px] bg-white/85 backdrop-blur-xl backdrop-saturate-150 dark:bg-zinc-900/80";

// Minimal group shape both views can provide (endpoint tree groups have no id).
export type PublicGroupRef = {
  name: string;
  icon?: string | null;
  color?: string | null;
};

// Group used by the filter toolbar: needs a stable id and a course count.
export type FilterGroup = PublicGroupRef & { id: string; count: number };

// Small pill that surfaces the owning course group on every card.
export function GroupBadge({ group }: { group?: PublicGroupRef | null }) {
  if (!group) return null;
  return (
    <Badge
      variant="secondary"
      className="gap-1 border-white/40 bg-white/50 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm dark:border-white/10 dark:bg-white/5"
      style={{ color: group.color ?? DEFAULT_ACCENT }}
    >
      {group.icon && (
        <span className="text-[0.95em] leading-none">{group.icon}</span>
      )}
      <span className="max-w-[130px] truncate">{group.name}</span>
    </Badge>
  );
}

// A soft accent-tinted glow rendered behind card content so the frosted-glass
// surface has something colorful to refract.
export function AccentGlow({ color }: { color: string }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-0"
      style={{
        background: `radial-gradient(120% 90% at 100% 0%, ${color}26, transparent 55%)`,
      }}
    />
  );
}

// Hover "moving border" — a colored blob that orbits the card's 4 quadrants
// when the card is hovered, creating a moving border of light behind the
// frosted-glass surface.
export function HoverBlob({ color }: { color: string }) {
  return (
    <div
      aria-hidden
      className="blob-border pointer-events-none absolute left-1/2 top-1/2 z-0 h-40 w-40 blur-2xl"
      style={{ backgroundColor: color }}
    />
  );
}

export function Breadcrumbs({
  items,
}: {
  items: { label: string; onClick?: () => void }[];
}) {
  return (
    <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="h-4 w-4" />}
          {item.onClick ? (
            <button
              onClick={item.onClick}
              className="max-w-[200px] truncate rounded px-1 py-0.5 transition hover:bg-muted hover:text-foreground"
            >
              {item.label}
            </button>
          ) : (
            <span className="max-w-[220px] truncate font-medium text-foreground">
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof BookOpen;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed py-16 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <Icon className="h-7 w-7 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {description}
      </p>
      {action && (
        <Button
          variant="outline"
          size="sm"
          className="mt-4 gap-1.5"
          onClick={action.onClick}
        >
          <X className="h-3.5 w-3.5" />
          {action.label}
        </Button>
      )}
    </div>
  );
}

// Search + course-group filter toolbar. Renders a frosted-glass panel
// matching the card aesthetic. `groups` entries need an id (endpoint views
// can key groups by name since the share-link tree has no group ids).
export function SearchFilterToolbar({
  search,
  onSearchChange,
  groups,
  selectedGroupIds,
  onToggleGroup,
  onClear,
  resultCount,
  totalCount,
}: {
  search: string;
  onSearchChange: (v: string) => void;
  groups: FilterGroup[];
  selectedGroupIds: Set<string>;
  onToggleGroup: (id: string) => void;
  onClear: () => void;
  resultCount: number;
  totalCount: number;
}) {
  const hasFilters = search.trim() !== "" || selectedGroupIds.size > 0;
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-white/50 bg-white/60 p-4 shadow-sm backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-zinc-900/40">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search courses by title…"
            className="h-10 pl-9 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 sm:shrink-0">
          <span className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{resultCount}</span>{" "}
            of {totalCount}
          </span>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={onClear}
            >
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>
      </div>

      {groups.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Groups
          </span>
          {groups.map((g) => (
            <GroupFilterChip
              key={g.id}
              group={g}
              active={selectedGroupIds.has(g.id)}
              onClick={() => onToggleGroup(g.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// A single course-group filter toggle pill. Active state fills with the
// group's own accent color so the selection is unmistakable.
export function GroupFilterChip({
  group,
  active,
  onClick,
}: {
  group: FilterGroup;
  active: boolean;
  onClick: () => void;
}) {
  const color = group.color ?? DEFAULT_ACCENT;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all",
        active
          ? "border-transparent text-white shadow-sm"
          : "border-border bg-background/60 text-foreground hover:bg-accent",
      )}
      style={
        active ? { backgroundColor: color, borderColor: color } : undefined
      }
    >
      {group.icon && (
        <span className="text-[0.95em] leading-none">{group.icon}</span>
      )}
      <span className="max-w-[140px] truncate">{group.name}</span>
      <span
        className={cn(
          "ml-0.5 rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums",
          active ? "bg-white/25 text-white" : "bg-muted text-muted-foreground",
        )}
      >
        {group.count}
      </span>
    </button>
  );
}

export function CourseCard({
  title,
  icon,
  accent,
  group,
  labCount,
  locked,
  onClick,
}: {
  title: string;
  icon?: string | null;
  accent: string;
  group?: PublicGroupRef | null;
  labCount: number;
  locked: boolean;
  onClick: () => void;
}) {
  return (
    <Card
      className={cn(CARD_OUTER, "p-0", locked && "cursor-not-allowed")}
      onClick={() => !locked && onClick()}
    >
      <HoverBlob color={accent} />
      <div className={cn(GLASS_FACE)}>
        <AccentGlow color={accent} />
        <div className="relative z-10 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-xl text-2xl"
              style={{ background: accent + "22" }}
            >
              {icon ? (
                <span className="leading-none">{icon}</span>
              ) : (
                <BookText className="h-5 w-5" style={{ color: accent }} />
              )}
            </div>
            <GroupBadge group={group} />
          </div>
          <h3 className="text-lg font-semibold leading-tight group-hover:text-primary">
            {title}
          </h3>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              {labCount} labs
            </span>
            {locked ? (
              <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                Course locked
                <Lock className="h-4 w-4" />
              </div>
            ) : (
              <div
                className="flex items-center gap-1.5 text-sm font-medium"
                style={{ color: accent }}
              >
                Open course
                <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function LabCard({
  title,
  accent,
  group,
  moduleCount,
  locked,
  linkType = "none",
  linkUrl,
  onClick,
}: {
  title: string;
  accent: string;
  group?: PublicGroupRef | null;
  moduleCount: number;
  locked: boolean;
  linkType?: LabLinkType;
  linkUrl?: string | null;
  onClick: () => void;
}) {
  const hasLink = linkType !== "none" && !!linkUrl;
  const LinkIcon =
    linkType === "download"
      ? FileArchive
      : linkType === "watch"
        ? PlayIcon
        : GlobeIcon;
  const linkLabel =
    linkType === "download"
      ? "Download"
      : linkType === "watch"
        ? "Watch"
        : "Browse";
  return (
    <Card
      className={cn(CARD_OUTER, "p-0", locked && "cursor-not-allowed")}
      onClick={() => !locked && onClick()}
      style={{ ["--accent" as string]: accent } as React.CSSProperties}
    >
      <HoverBlob color={accent} />
      <div className={cn(GLASS_FACE)}>
        <AccentGlow color={accent} />
        <div className="relative z-10 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl"
              style={{ background: accent + "22", color: accent }}
            >
              <FlaskConical className="h-5 w-5" />
            </div>
            <div className="flex items-center gap-2 justify-center">
              {hasLink && (
                <a
                  href={linkUrl!}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 rounded-md bg-background px-2 py-1 text-xs font-medium text-foreground transition hover:bg-accent hover:text-white"
                  aria-label={linkLabel}
                >
                  <LinkIcon className="h-3.5 w-3.5" />
                  {linkLabel}
                </a>
              )}

              <GroupBadge group={group} />
            </div>
          </div>
          <h3 className="min-w-0 text-base font-semibold leading-tight transition-colors group-hover:text-[var(--accent)] line-clamp-1 hover:text-nowrap">
            {title}
          </h3>
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {moduleCount} modules
            </span>
            <div className="flex items-center gap-2">
              {locked ? (
                <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                  Lab locked
                  <Lock className="h-4 w-4" />
                </span>
              ) : (
                <span
                  className="flex items-center gap-1.5 text-sm font-medium"
                  style={{ color: accent }}
                >
                  Open lab
                  <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function ModuleCard({
  title,
  index,
  accent,
  group,
  slideCount,
  locked,
  onClick,
}: {
  title: string;
  index: number;
  accent: string;
  group?: PublicGroupRef | null;
  slideCount: number;
  locked: boolean;
  onClick: () => void;
}) {
  return (
    <Card
      className={cn(CARD_OUTER, "p-0", locked && "cursor-not-allowed")}
      onClick={() => !locked && onClick()}
      style={{ ["--accent" as string]: accent } as React.CSSProperties}
    >
      <HoverBlob color={accent} />
      <div className={cn(GLASS_FACE)}>
        <AccentGlow color={accent} />
        <div className="relative z-10 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl"
              style={{ background: accent + "22", color: accent }}
            >
              <Presentation className="h-5 w-5" />
            </div>
            <GroupBadge group={group} />
          </div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Module {index + 1}
          </p>
          <h3 className="mt-0.5 text-base font-semibold leading-tight transition-colors group-hover:text-[var(--accent)] line-clamp-1 hover:text-nowrap">
            {title}
          </h3>
          <div className="mt-4 flex items-center justify-between">
            <span className="rounded-full bg-muted/70 px-2 py-0.5 text-xs font-medium text-muted-foreground backdrop-blur-sm">
              {slideCount} slides
            </span>
            {locked ? (
              <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                Slides locked
                <Lock className="h-4 w-4" />
              </div>
            ) : (
              <div
                className="flex items-center gap-1.5 text-sm font-medium"
                style={{ color: accent }}
              >
                <Play /> Present slides
                <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function Play() {
  return <ListOrdered className="h-4 w-4" />;
}

// Icon shown for the external link chip on a lab card.
export { ExternalLink as LabExternalLinkIcon };
