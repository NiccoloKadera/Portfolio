import type { NextAdminOptions, UploadedFile } from "@premieroctet/next-admin";
import { deleteFile, uploadFile } from "@/lib/storage";

const isUploadedFile = (v: unknown): v is UploadedFile =>
  typeof v === "object" && v !== null && "buffer" in v;

export const options: NextAdminOptions = {
  title: "Portfolio Admin",
  model: {
    Experience: {
      toString: (e) => e.titleEn,
      title: "Experiences",
      list: {
        display: ["titleEn", "titleIt", "type", "area", "organization", "startDate", "published", "sortOrder"],
        search: ["titleEn", "titleIt", "summaryEn", "summaryIt", "roleEn", "roleIt"],
        defaultSort: { field: "sortOrder", direction: "asc" },
      },
      edit: {
        fields: {
          color: { format: "color", helperText: "Colour of its block in the portfolio" },
          area: { helperText: "Level of the portfolio (empty = the default area of its type)" },
          descriptionEn: { format: "textarea", helperText: "Text for the PDFs (CV). The portfolio shows the sections." },
          descriptionIt: { format: "textarea", helperText: "Italian text for the PDFs (empty = the English one)" },
          titleIt: { helperText: "Italian title (empty = the English one)" },
          roleIt: { helperText: "Italian role (empty = the English one)" },
          summaryIt: { helperText: "Italian summary (empty = the English one)" },
          isSeed: { disabled: true, helperText: "Test data from `yarn setUpBase`" },
        },
      },
    },
    ExperienceSection: {
      toString: (s) => s.titleEn ?? "Section",
      title: "Experience sections",
      list: { display: ["titleEn", "experience", "sortOrder"] },
      edit: {
        fields: {
          contentEn: { format: "textarea", helperText: "Markdown" },
          contentIt: { format: "textarea", helperText: "Italian version, Markdown (empty = the English one)" },
        },
      },
    },
    Area: {
      toString: (a) => a.nameEn,
      title: "Areas",
      list: {
        display: ["sortOrder", "nameEn", "nameIt", "shortEn", "shortIt", "slug"],
        defaultSort: { field: "sortOrder", direction: "asc" },
      },
      edit: {
        fields: {
          sortOrder: { helperText: "Position of the level in the portfolio (lower = earlier)" },
          slug: { helperText: "Stable key used by the code for the default area of a type: don't change it" },
          nameIt: { helperText: "Italian name (empty = the English one)" },
          shortEn: { helperText: "Short name for the status bar and the menus (empty = the full name)" },
          shortIt: { helperText: "Italian short name (empty = the Italian name)" },
        },
      },
    },
    Organization: {
      toString: (o) => o.name,
      title: "Organizations",
      list: { display: ["name", "website"], search: ["name"] },
    },
    Media: {
      toString: (m) => m.alt ?? m.storageKey ?? m.url,
      list: {
        display: ["url", "alt", "mimeType", "width", "height", "createdAt"],
        search: ["url", "alt", "storageKey"],
        defaultSort: { field: "createdAt", direction: "desc" },
      },
      edit: {
        display: ["url", "alt", "storageKey", "mimeType", "size", "width", "height"],
        fields: {
          url: {
            format: "file",
            helperText: "Upload an image or a file: it is stored on Vercel Blob.",
            handler: {
              // Fallback only: the upload normally happens in hooks.beforeDb below
              upload: async (buffer, infos) => (await uploadFile(buffer, infos.name, infos.type)).url,
              deleteFile,
              uploadErrorMessage: "Upload failed. Check BLOB_READ_WRITE_TOKEN.",
            },
          },
          storageKey: { disabled: true },
          mimeType: { disabled: true },
          size: { disabled: true, helperText: "Bytes" },
          width: { disabled: true },
          height: { disabled: true },
        },
        hooks: {
          // Upload here so we can also save path, type, size and image dimensions
          async beforeDb(data) {
            const file = Array.isArray(data.url) ? data.url.find(isUploadedFile) : undefined;
            if (!file) return data;
            const stored = await uploadFile(file.buffer, file.infos.name, file.infos.type);
            return {
              ...data,
              url: stored.url,
              storageKey: stored.storageKey,
              mimeType: stored.mimeType,
              size: String(stored.size),
              width: stored.width === null ? null : String(stored.width),
              height: stored.height === null ? null : String(stored.height),
            };
          },
        },
      },
      middlewares: {
        // Remove the old file from Blob when it is replaced or the record is deleted
        edit: async (updated, current) => {
          if (updated.url && updated.url !== current.url) await deleteFile(current.url);
          return true;
        },
        delete: async (media) => deleteFile(media.url),
      },
    },
    Language: {
      toString: (l) => l.nameEn,
      list: { display: ["nameEn", "nameIt", "level", "sortOrder"] },
    },
    LanguageCertificate: {
      toString: (c) => c.titleEn,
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
      { title: "Content", models: ["Experience", "ExperienceSection", "Area", "Organization", "Language", "LanguageCertificate", "Media"] },
      { title: "Inbox", models: ["ContactMessage"] },
    ],
  },
};
