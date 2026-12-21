import type { NextAdminOptions } from "@premieroctet/next-admin";

export const options: NextAdminOptions = {
  title: "Portfolio Admin",
  model: {
    Experience: {
      toString: (e) => e.title,
      title: "Experiences",
      list: {
        display: ["title", "type", "organization", "startDate", "published", "sortOrder"],
        search: ["title", "summary", "role"],
        defaultSort: { field: "sortOrder", direction: "asc" },
      },
    },
    ExperienceSection: {
      toString: (s) => s.title ?? "Section",
      title: "Experience sections",
      list: { display: ["title", "experience", "sortOrder"] },
    },
    Organization: {
      toString: (o) => o.name,
      title: "Organizations",
      list: { display: ["name", "website"], search: ["name"] },
    },
    Media: {
      toString: (m) => m.alt ?? m.url,
      list: { display: ["url", "alt", "mimeType", "createdAt"], search: ["url", "alt"] },
    },
    Language: {
      toString: (l) => l.name,
      list: { display: ["name", "level", "sortOrder"] },
    },
    LanguageCertificate: {
      toString: (c) => c.title,
    },
    ContactMessage: {
      toString: (c) => `${c.firstName} – ${c.email}`,
      title: "Messages",
      list: {
        display: ["firstName", "lastName", "email", "createdAt", "readAt"],
        search: ["firstName", "lastName", "email", "message"],
        defaultSort: { field: "createdAt", direction: "desc" },
      },
    },
  },
  sidebar: {
    groups: [
      { title: "Content", models: ["Experience", "ExperienceSection", "Organization", "Language", "LanguageCertificate", "Media"] },
      { title: "Inbox", models: ["ContactMessage"] },
    ],
  },
};
