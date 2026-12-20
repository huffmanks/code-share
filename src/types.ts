import type { CollectionEntry } from "astro:content";

import type { CodeLanguage } from "@/content.config";
import type { customIcons } from "@/lib/constants";

export type Snippet = CollectionEntry<"snippets">;
export type Cheatsheet = CollectionEntry<"cheatsheets">;

export type IconName = (typeof customIcons)[number];

export type Fragment = {
  filename: string;
  label: string;
  language: CodeLanguage;
  position: number;
  code: string;
};

export type FragmentWithCodeHtml = Fragment & {
  codeHtml: string;
};

export type SnippetWithHtml = Snippet & {
  codeFragments: FragmentWithCodeHtml[];
};

export type SelectedLanguage = string;
export type ToggleView = "grid" | "list" | "table";
export type SortField = "title" | "updatedAt" | "popular";
export type SortDirection = "asc" | "desc";

export type SnippetMetrics = {
  copyCount: number;
  lastCopiedAt: number | null;
};

export type SnippetMetricsStore = Record<string, SnippetMetrics>;

export type LanguageInfo = {
  extension: string;
  label: string;
  color: string;
  aliases: string[];
  mimeType: string;
};

export type SettingsForm = {
  username: string;
  hostname: string;
  baseSubDomain: string;
  timeZone: string;
  serverIpAddress: string;
  clientIpAddress: string;
  virtualIpAddress: string;
  gatewayIpAddress: string;
  subnet: string;
  dockerPath: string;
  externalHddPath: string;
  externalHddUuid: string;
  nfsSharePath: string;
  nfsMountPath: string;
  rsyncSrcPath: string;
  rsyncDestPath: string;
  smbSharePath: string;
};

export type Category = "Docker" | "HDD" | "File sharing" | "Networking" | "User";
export type CategorySlug = "docker" | "hdd" | "file-sharing" | "networking" | "user";

export type TimeZone = {
  identifier: string;
  offset: string;
};

export type SettingsFormField = {
  id: string;
  label: string;
  placeholder: string;
  example: string;
  name: keyof SettingsForm;
  isPath?: boolean;
  selectOptions?: Array<TimeZone>;
  defaultValue: string;
  category: Category;
  categorySlug: CategorySlug;
};
