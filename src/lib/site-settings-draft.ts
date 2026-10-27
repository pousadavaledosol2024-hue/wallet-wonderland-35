/** Rebase a form on fresh settings without replacing fields the user edited. */
export function rebaseSettingsDraft(previous: Record<string, string>, draft: Record<string, string>, loaded: Record<string, string>) {
  return Object.fromEntries(Object.entries(loaded).map(([key, value]) => [key, draft[key] !== undefined && draft[key] !== previous[key] ? draft[key] : value]));
}

/** Only explicit edits are submitted; unedited blank fields cannot erase saved data. */
export function changedSettings(loaded: Record<string, string>, draft: Record<string, string>) {
  return Object.fromEntries(Object.entries(draft).filter(([key, value]) => value !== loaded[key]));
}