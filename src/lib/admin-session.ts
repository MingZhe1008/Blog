// Next passes a text/plain action rejection to the client as an Error.
// Only match our own code. Never render transport error messages.
export const SESSION_EXPIRED = "BLOG_ADMIN_SESSION_EXPIRED";

export function isSessionExpired(error: unknown) {
  return error instanceof Error && error.message === SESSION_EXPIRED;
}
