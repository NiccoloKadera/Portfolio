import type { PrismaClient } from "@premieroctet/next-admin";
import { createHandler } from "@premieroctet/next-admin/appHandler";
import { getAdminSession } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { options } from "@/app/(admin)/admin/options";

const { run } = createHandler({
  apiBasePath: "/api/admin",
  prisma: prisma as unknown as PrismaClient,
  options,
});

// Every admin API call requires an admin session
async function handler(req: Request, ctx: RouteContext<"/api/admin/[[...nextadmin]]">) {
  if (!(await getAdminSession(req.headers))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { nextadmin = [] } = await ctx.params;
  return run(req, { params: Promise.resolve({ nextadmin }) });
}

export { handler as DELETE, handler as GET, handler as POST };
