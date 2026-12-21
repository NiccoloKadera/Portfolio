import { headers } from "next/headers";
import { auth } from "./auth";

// Returns the session only if the logged-in user is an admin
export async function getAdminSession(reqHeaders?: Headers) {
  const session = await auth.api.getSession({
    headers: reqHeaders ?? (await headers()),
  });
  return session?.user.isAdmin ? session : null;
}
