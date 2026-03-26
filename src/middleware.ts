import createMiddleware from "next-intl/middleware";
import { routing } from "./routing";

export default createMiddleware(routing);

export const config = {
  // Match all pathnames except for
  // - files with an extension (e.g. favicon.ico)
  // - Next.js internals (_next)
  // - API routes
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)",
  ],
};
