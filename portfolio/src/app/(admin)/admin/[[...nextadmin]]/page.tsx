import type { PrismaClient, PromisePageProps } from "@premieroctet/next-admin";
import { NextAdmin } from "@premieroctet/next-admin/adapters/next";
import { getNextAdminProps } from "@premieroctet/next-admin/appRouter";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { options } from "../options";

export default async function AdminPage({ params, searchParams }: PromisePageProps) {
  if (!(await getAdminSession())) redirect("/login");

  const props = await getNextAdminProps({
    params: (await params).nextadmin,
    searchParams: await searchParams,
    basePath: "/admin",
    apiBasePath: "/api/admin",
    prisma: prisma as unknown as PrismaClient,
    options,
  });

  return <NextAdmin {...props} />;
}
