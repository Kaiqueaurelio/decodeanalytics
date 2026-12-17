// Collapsible sidebar groups: which sections the user folded, persisted
// locally. The group containing the active route always stays open so the
// current page is never hidden inside a folded group.

export const NAV_GROUPS_STORAGE_KEY = "decode_nav_closed_groups";

export function parseClosedGroups(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}

export function toggleClosedGroup(closed: string[], section: string): string[] {
  return closed.includes(section)
    ? closed.filter((value) => value !== section)
    : [...closed, section];
}

export function isGroupOpen(
  closed: string[],
  section: string,
  containsActiveRoute: boolean,
): boolean {
  if (containsActiveRoute) return true;
  return !closed.includes(section);
}
