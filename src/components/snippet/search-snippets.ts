import type {
  SelectedLanguage,
  SnippetWithHtml,
  SortDirection,
  SortField,
  ToggleView,
} from "@/types";

import { getLanguagesInfo } from "@/components/snippet/languages";

const weights = {
  title: 100,
  language: 60,
  tags: 40,
  description: 20,
} as const;

function normalize(value: string): string {
  return value.toLowerCase().trim();
}

function getMatchScore(value: string, term: string, weight: number): number {
  if (!value) return 0;
  if (value === term) return weight * 3;
  if (value.startsWith(term)) return weight * 2;

  if (value.split(/\s+/).some((word) => word.startsWith(term))) {
    return weight * 1.5;
  }

  if (value.includes(term)) return weight;

  return 0;
}

export interface SnippetSearchEntry {
  snippet: SnippetWithHtml;
  title: string;
  language: string;
  tags: string;
  description: string;
}

export function buildSnippetSearchIndex(snippets: SnippetWithHtml[]): SnippetSearchEntry[] {
  return snippets.map((snippet) => {
    const languages = getLanguagesInfo(snippet.data.fragments)
      .map((language) => `${language.label} ${language.extension}`)
      .join(" ");

    return {
      snippet,
      title: normalize(snippet.data.title),
      language: normalize(languages),
      tags: normalize(snippet.data.tags.join(" ")),
      description: normalize(snippet.data.description),
    };
  });
}

export function getSnippetSearchScore(entry: SnippetSearchEntry, query: string): number {
  const terms = normalize(query).split(/\s+/).filter(Boolean);

  if (!terms.length) return 0;

  let totalScore = 0;

  for (const term of terms) {
    const termScore =
      getMatchScore(entry.title, term, weights.title) +
      getMatchScore(entry.language, term, weights.language) +
      getMatchScore(entry.tags, term, weights.tags) +
      getMatchScore(entry.description, term, weights.description);

    if (termScore === 0) return 0;

    totalScore += termScore;
  }

  return totalScore;
}

export interface QueryState {
  search: string;
  language: SelectedLanguage;
  field: SortField;
  direction: SortDirection;
  view: ToggleView;
}

export const DEFAULT_QUERY: QueryState = {
  search: "",
  language: "",
  field: "popular",
  direction: "desc",
  view: "grid",
};

export function getInitialQuery(): QueryState {
  if (typeof window === "undefined") return DEFAULT_QUERY;

  const params = new URLSearchParams(window.location.search);
  const field = params.get("field");
  const direction = params.get("direction");
  const view = params.get("view");

  return {
    search: params.get("search") ?? DEFAULT_QUERY.search,
    language: params.get("language") ?? DEFAULT_QUERY.language,
    field:
      field === "title" || field === "updatedAt" || field === "popular"
        ? field
        : DEFAULT_QUERY.field,
    direction:
      direction === "desc" ? "desc" : direction === "asc" ? "asc" : DEFAULT_QUERY.direction,
    view: view === "list" || view === "table" ? view : DEFAULT_QUERY.view,
  };
}

export function writeUrl(query: QueryState) {
  if (typeof window === "undefined") return;

  const params = new URLSearchParams();

  for (const key of Object.keys(query) as (keyof QueryState)[]) {
    if (key === "field" || query[key] !== DEFAULT_QUERY[key]) {
      params.set(key, query[key]);
    }
  }
  const qs = params.toString();
  const pathname = window.location.pathname.endsWith("/")
    ? window.location.pathname
    : `${window.location.pathname}/`;
  const next = qs ? `${pathname}?${qs}` : pathname;

  if (next !== pathname + window.location.search) {
    window.history.replaceState(window.history.state, "", next);
  }
}
