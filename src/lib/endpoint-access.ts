// Shared helpers for the Endpoint Access feature.

import type { EndpointOverrides, EndpointOverrideValue } from "@/lib/types";

// Parse the endpoint's overrides JSON column into a typed map. Tolerates
// null/invalid/foreign shapes so a corrupted row can never crash the API.
export function parseOverrides(raw: string | null | undefined): EndpointOverrides {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: EndpointOverrides = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === "open" || value === "lock") out[key] = value as EndpointOverrideValue;
    }
    return out;
  } catch {
    return {};
  }
}

// Parse the endpoint's course scope (course_ids JSON column): an array of
// course ids the link includes. Returns:
//   null  → no scope stored (legacy endpoints): every course is included
//   array → exactly those courses (possibly empty)
export function parseCourseIds(raw: string | null | undefined): string[] | null {
  if (raw === null || raw === undefined) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    return null;
  }
}

export { resolveEndpointAccess, resolveScopedAccess } from "@/lib/types";
