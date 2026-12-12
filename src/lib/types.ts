// Shared types for the lab documentation app

export type FlowNode = {
  id: string;
  label: string;
  type: "start" | "process" | "decision" | "end" | "io";
};

export type CourseGroup = {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
  courses?: Course[];
  _count?: { courses: number };
};

export type Course = {
  id: string;
  groupId: string | null;
  title: string;
  icon: string | null;
  color: string | null;
  order: number;
  hidden: boolean;
  locked: boolean;
  createdAt: string;
  updatedAt: string;
  labs?: Lab[];
  group?: CourseGroup | null;
  _count?: { labs: number };
};

// The kind of external link a lab can expose.
// "none"    -> no link (default)
// "download" -> a downloadable resource (zip/file), shown with a download icon
// "watch"   -> a watchable resource (video/stream), shown with a play icon
// "browse"  -> a browsable resource (website/page), shown with a globe icon
export type LabLinkType = "none" | "download" | "watch" | "browse";

export type Lab = {
  id: string;
  courseId: string;
  title: string;
  order: number;
  hidden: boolean;
  locked: boolean;
  linkType: LabLinkType;
  linkUrl: string | null;
  createdAt: string;
  updatedAt: string;
  modules?: Module[];
  _count?: { modules: number };
};

export type Module = {
  id: string;
  labId: string;
  title: string;
  explanation: string | null;
  overview: string | null;
  flow: string | null; // JSON string of FlowNode[]
  output: string | null;
  outputCode: string | null;
  outputCodeLang: string | null;
  outputImage: string | null;
  outputImageFileId: string | null;
  outputImageCaption: string | null;
  order: number;
  hidden: boolean;
  locked: boolean;
  // Per-section visibility — hide the flow diagram / output slide from the
  // public view (admins always see everything in the editor).
  flowHidden: boolean;
  outputHidden: boolean;
  explanationHidden: boolean;
  // JSON string of DownloadButton[] — buttons rendered on the procedure
  // slides of the public slide viewer.
  downloadButtons: string | null;
  createdAt: string;
  updatedAt: string;
  steps?: Step[];
  _count?: { steps: number };
};

// A downloadable resource attached to a module's procedure slides. Admins
// can add any number of these; each renders as a solid #7700ff button with
// a cloud-download icon in the top-right of the procedure slides.
export type DownloadButton = {
  id: string;
  name: string;
  url: string;
};

// Parse the module's downloadButtons JSON column (string from the server,
// or an already-parsed array from some callers).
export function parseDownloadButtons(
  raw: string | DownloadButton[] | null | undefined
): DownloadButton[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as DownloadButton[]) : [];
  } catch {
    return [];
  }
}

export type CodeSnippet = {
  id: string;
  title?: string;
  lang: string;
  code: string;
};

// A unified content block within a step. Steps store an ordered list of these
// so that descriptions, code snippets, and illustration images can each appear
// multiple times and in any order. "Add" buttons between blocks let the admin
// insert a new block of any type at any position.
export type StepBlock =
  | { type: "description"; id: string; html: string }
  | { type: "snippet"; id: string; lang: string; code: string; title?: string }
  | { type: "image"; id: string; url: string; fileId: string | null; caption: string | null };

export type Step = {
  id: string;
  moduleId: string;
  title: string;
  description: string | null;
  code: string | null;
  codeLang: string | null;
  snippets: CodeSnippet[] | null;
  blocks: StepBlock[] | null;
  image: string | null;
  imageFileId: string | null;
  imageCaption: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
};

export const DEFAULT_ACCENT = "#0d9488";

// Download buttons on procedure slides use #70f (= #7700ff expanded) as
// their background with white text and a cloud-download icon.
export const DOWNLOAD_BUTTON_BG = "#7700ff";

// ─── Endpoint Access (presigned-style share links) ───

// Per-course / per-lab / per-module access override for an endpoint link:
//   "open" — force visible + openable, even if publicly hidden/locked
//   "lock" — force visible but locked, even if publicly open
// Absent — keep the default public behavior.
export type EndpointOverrideValue = "open" | "lock";
export type EndpointOverrides = Record<string, EndpointOverrideValue>;

export type EndpointAccess = {
  id: string;
  name: string;
  token: string;
  expiresAt: string | null; // null = the link never expires
  active: boolean;
  overrides: string; // JSON string of EndpointOverrides
  courseIds: string | null; // JSON string of course id[] — null = all courses (legacy)
  createdAt: string;
  updatedAt: string;
};

// Resolve the effective hidden/locked state for a node of the endpoint tree.
// `chain` lists the node's own id FIRST, then its ancestors (module → lab →
// course): the most specific override wins, so admins can lock a whole
// course yet still open one module inside it. Without any override along the
// chain, the node's public flags apply unchanged.
export function resolveScopedAccess(
  overrides: EndpointOverrides,
  chain: string[],
  publicHidden: boolean,
  publicLocked: boolean
): { hidden: boolean; locked: boolean } {
  for (const id of chain) {
    const ov = overrides[id];
    if (ov === "open") return { hidden: false, locked: false };
    if (ov === "lock") return { hidden: false, locked: true };
  }
  return { hidden: publicHidden, locked: publicLocked };
}

export function resolveEndpointAccess(
  overrides: EndpointOverrides,
  id: string,
  publicHidden: boolean,
  publicLocked: boolean
): { hidden: boolean; locked: boolean } {
  return resolveScopedAccess(overrides, [id], publicHidden, publicLocked);
}

// ─── Admin accounts (user management) ───
export type AdminRole = "superadmin" | "admin" | "educator";

export type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  // Endpoints assigned for educators to manage access overrides on.
  endpointIds?: string[];
  createdAt: string;
  updatedAt: string;
};

// Whether the public view should show the "Overview & Flow" slide for a
// module. Hiding the flow hides the ENTIRE slide from the public view —
// overview text and flow diagram together — so no part of the flow page
// leaks. Admins still see everything in the editor.
export function hasOverviewSlide(
  m: Pick<Module, "flowHidden">
): boolean {
  return !m.flowHidden;
}

// Resolve the accent color for a course from its Course Group.
// Courses no longer carry their own color — they inherit the group's color.
export function courseAccent(course: { group?: CourseGroup | null }): string {
  return course.group?.color ?? DEFAULT_ACCENT;
}
