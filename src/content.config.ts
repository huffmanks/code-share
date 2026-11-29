import { docsLoader } from "@astrojs/starlight/loaders";
import { docsSchema } from "@astrojs/starlight/schema";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

import { customIcons } from "@/lib/constants";

const referenceItemSchema = z.object({
  href: z.url(),
  label: z.string().trim().min(1),
  icon: z.enum(customIcons).optional(),
});

const referenceGroupSchema = z.object({
  heading: z.string().trim().min(1),
  items: z.array(referenceItemSchema).min(1),
});

const updatedDateSchema = z
  .date()
  .transform((date) => new Date(date.getTime() + 5 * 60 * 60 * 1000));

const referencesSchema = z.array(z.union([referenceItemSchema, referenceGroupSchema])).optional();

export type References = z.infer<typeof referencesSchema>;

const codeLanguages = [
  "astro",
  "bashrc",
  "conf",
  "config",
  "cpp",
  "css",
  "env",
  "go",
  "html",
  "java",
  "js",
  "json",
  "jsx",
  "md",
  "mdx",
  "php",
  "ps1",
  "py",
  "rb",
  "regex",
  "rs",
  "sh",
  "sql",
  "svelte",
  "toml",
  "ts",
  "tsx",
  "txt",
  "vue",
  "xml",
  "yaml",
  "yml",
] as const;

const codeLanguageSchema = z.enum(codeLanguages);
export type CodeLanguage = z.infer<typeof codeLanguageSchema>;

const executionFields = z.object({
  code: z.string().optional(),
  secondaryCode: z
    .object({
      title: z.string().trim().min(1),
      code: z.string().min(1),
    })
    .optional(),
  codeLang: codeLanguageSchema.default("sh").optional(),
  example: z.string().optional(),
  commands: z.array(z.array(z.string())).optional(),
  regex: z
    .object({
      steps: z
        .array(
          z.object({
            find: z.string().trim().min(1),
            replace: z.string().trim().min(1),
          })
        )
        .min(1),
    })
    .optional(),
  comment: z.string().optional(),
});

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      extend: z.object({
        references: referencesSchema,
      }),
    }),
  }),
  snippets: defineCollection({
    loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/snippets" }),
    schema: z.object({
      title: z.string().trim().min(1),
      description: z.string().trim().min(1),
      tags: z.array(z.string().trim().min(1)).min(1),
      updatedAt: updatedDateSchema,
      fragments: z
        .array(
          z.object({
            filename: z.string().trim().min(1),
            label: z.string().trim().min(1),
            language: codeLanguageSchema,
            position: z.number().default(0),
            code: z.string().min(1),
          })
        )
        .min(1),
    }),
  }),
  cheatsheets: defineCollection({
    loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/cheatsheets" }),
    schema: z.object({
      title: z.string().trim().min(1),
      description: z.string().trim().min(1),
      updatedAt: updatedDateSchema,
      groups: z
        .array(
          z.object({
            title: z.string().trim().min(1),
            description: z.string().trim().min(1),
            syntax: z.string().optional(),
            items: z
              .array(
                z.object({
                  label: z.string().trim().min(1),
                  description: z.string().optional(),
                  ...executionFields.shape,
                  platforms: z
                    .array(
                      z
                        .object({
                          os: z.array(z.enum(["macos", "linux", "windows"])).min(1),
                        })
                        .extend(executionFields.shape)
                    )
                    .optional(),
                })
              )
              .optional(),
          })
        )
        .min(1),
    }),
  }),
};
