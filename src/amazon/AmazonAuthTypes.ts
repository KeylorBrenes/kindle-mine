/**
 * Shared between AmazonAuthService.ts and ui/AmazonSignInModal.ts,
 * split into its own file to avoid a circular import between them
 * (AmazonAuthService dynamically imports the modal; the modal needs
 * these types/error from AmazonAuthService's "public" surface).
 */

// "unsupported" isn't a member of this union: when the sign-in webview
// never becomes usable, signIn() rejects with AmazonAuthUnsupportedError
// instead of resolving, so callers can't silently ignore it.
export type AmazonLoginResult = "success" | "cancelled" | "timeout" | "navigation-error";

/**
 * Thrown when no installed browser can show Amazon's own login page. The
 * CLI must surface it rather than fall back to an insecure method.
 */
export class AmazonAuthUnsupportedError extends Error {
  constructor() {
    super(
      "No supported browser found. Install Chromium or Chrome, or set KINDLE_MINE_BROWSER to its absolute path.",
    );
    this.name = "AmazonAuthUnsupportedError";
  }
}
