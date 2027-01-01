// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/** Resolve the Android runtime permissions available through the page API.
 * @param value - Application target IDs mapped to Android permission names.
 * @param notificationsEnabled - Include the standard notifications target.
 * @returns Validated target declarations shared by packaging and capability resolution.
 */
export const resolveAndroidPermissionTargets = (
  value: unknown,
  notificationsEnabled: boolean,
): Readonly<Record<string, string>> => {
  if (
    value !== undefined &&
    (value === null || typeof value !== "object" || Array.isArray(value))
  )
    throw new Error("android.permissionTargets must be an object.");
  const targets = new Map<string, string>();
  for (const [id, permission] of Object.entries(value ?? {})) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]*$/u.test(id) ||
      typeof permission !== "string" ||
      !/^android\.permission\.[A-Z][A-Z0-9_]*$/u.test(permission)
    )
      throw new Error(
        `Invalid android.permissionTargets declaration for ${id}.`,
      );
    targets.set(id, permission);
  }
  if (notificationsEnabled) {
    const permission = "android.permission.POST_NOTIFICATIONS";
    if (
      targets.has("notifications") &&
      targets.get("notifications") !== permission
    )
      throw new Error("The notifications target requires POST_NOTIFICATIONS.");
    targets.set("notifications", permission);
  }
  return Object.fromEntries(targets);
};
