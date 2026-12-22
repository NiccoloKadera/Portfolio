import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

// Picks the language (URL, cookie, then the browser's Accept-Language) for the public site
export default createMiddleware(routing);

export const config = {
  // not the admin, the API, Next internals or files
  matcher: ["/((?!api|admin|login|_next|_vercel|.*\\..*).*)"],
};
