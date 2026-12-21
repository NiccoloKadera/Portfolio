"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { signIn } from "@/lib/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const identifier = String(form.get("identifier")).trim();
    const password = String(form.get("password"));
    // Email if it contains "@", otherwise username
    const { error } = identifier.includes("@")
      ? await signIn.email({ email: identifier, password })
      : await signIn.username({ username: identifier, password });
    if (error) return setError(error.message ?? "Login failed");
    router.push("/admin");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <form
        onSubmit={onSubmit}
        className="flex w-full max-w-sm flex-col gap-3 rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900"
      >
        <h1 className="text-xl font-semibold">Admin login</h1>
        <input name="identifier" type="text" autoComplete="username" placeholder="Email or username" required className="rounded-md border border-gray-300 bg-transparent p-2 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700" />
        <input name="password" type="password" autoComplete="current-password" placeholder="Password" required className="rounded-md border border-gray-300 bg-transparent p-2 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700" />
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <button type="submit" className="rounded-md bg-indigo-600 p-2 font-medium text-white hover:bg-indigo-500">Login</button>
      </form>
    </main>
  );
}
