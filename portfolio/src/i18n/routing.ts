import { defineRouting } from "next-intl/routing";

// English is the default and lives at "/", Italian at "/it"
export const routing = defineRouting({
  locales: ["en", "it"],
  defaultLocale: "en",
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
