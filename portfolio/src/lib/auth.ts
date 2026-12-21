import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { prisma } from "./prisma";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
  },
  user: {
    // Better Auth requires `name`: stored in the `firstName` column
    fields: { name: "firstName" },
    additionalFields: {
      lastName: { type: "string", required: false },
      // Set only via `yarn createsuperuser`, never from the client
      isAdmin: { type: "boolean", defaultValue: false, input: false },
    },
  },
  plugins: [username(), nextCookies()], // nextCookies must stay last
});
