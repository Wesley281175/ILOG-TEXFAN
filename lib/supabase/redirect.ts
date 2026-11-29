export function safeRedirectPath(
  requestedPath: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (
    !requestedPath ||
    !requestedPath.startsWith("/") ||
    requestedPath.startsWith("//") ||
    requestedPath.includes("\\")
  ) {
    return fallback;
  }

  return requestedPath;
}
