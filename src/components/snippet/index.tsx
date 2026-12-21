import { useMemo, useRef, useState } from "preact/hooks";

import { LS_SNIPPET_METRICS_KEY } from "@/lib/constants";
import { getStoredValues } from "@/lib/local-storage";
import type { SnippetMetricsStore, SnippetWithHtml, SortField } from "@/types";

import { ButtonIcon } from "@/components/preact-icons";
import SnippetGrid from "@/components/snippet/grid";
import { getLanguagesInfo, languageMap } from "@/components/snippet/languages";
import SnippetList from "@/components/snippet/list";
import {
  buildSnippetSearchIndex,
  getInitialQuery,
  getSnippetSearchScore,
  writeUrl,
  type QueryState,
} from "@/components/snippet/search-snippets";
import SnippetTable from "@/components/snippet/table";

import styles from "@/styles/index.module.css";

interface SnippetContainerProps {
  snippets: SnippetWithHtml[];
}

export default function SnippetContainer({ snippets }: SnippetContainerProps) {
  const [query, setQuery] = useState<QueryState>(() => getInitialQuery());
  const [searchInput, setSearchInput] = useState(query.search);
  const [debouncedSearch, setDebouncedSearch] = useState(query.search);
  const debounceTimer = useRef<number | undefined>(undefined);

  const metrics = getStoredValues<SnippetMetricsStore>(LS_SNIPPET_METRICS_KEY, {});
  const searchIndex = useMemo(() => buildSnippetSearchIndex(snippets), [snippets]);

  const languageOptions = useMemo(() => {
    const fragments = snippets.flatMap((snippet) => snippet.data.fragments);

    return getLanguagesInfo([...fragments].sort((a, b) => a.language.localeCompare(b.language)));
  }, [snippets]);

  const formattedSnippets = useMemo(() => {
    const filtered = searchIndex.filter(({ snippet }) =>
      query.language
        ? snippet.data.fragments.some(
            (fragment) => languageMap[fragment.language.toLowerCase()]?.extension === query.language
          )
        : true
    );

    const searched = filtered
      .map((entry) => ({
        snippet: entry.snippet,
        score: debouncedSearch ? getSnippetSearchScore(entry, debouncedSearch) : 0,
      }))
      .filter(({ score }) => !debouncedSearch || score > 0);

    return searched
      .sort((a, b) => {
        if (debouncedSearch && a.score !== b.score) {
          return b.score - a.score;
        }

        const direction = query.direction === "desc" ? -1 : 1;

        if (query.field === "popular") {
          const metricsA = metrics[a.snippet.id];
          const metricsB = metrics[b.snippet.id];

          const copiesA = metricsA?.copyCount ?? 0;
          const copiesB = metricsB?.copyCount ?? 0;

          if (copiesA > 0 !== copiesB > 0) {
            return (copiesB > 0 ? 1 : -1) * -direction;
          }

          if (copiesA !== copiesB) {
            return (copiesB - copiesA) * -direction;
          }

          if (copiesA > 0) {
            return ((metricsB?.lastCopiedAt ?? 0) - (metricsA?.lastCopiedAt ?? 0)) * -direction;
          }
        }

        const aValue =
          query.field === "title"
            ? a.snippet.data.title.toLowerCase()
            : new Date(a.snippet.data.updatedAt).getTime();

        const bValue =
          query.field === "title"
            ? b.snippet.data.title.toLowerCase()
            : new Date(b.snippet.data.updatedAt).getTime();

        return aValue < bValue ? -direction : aValue > bValue ? direction : 0;
      })
      .map(({ snippet }) => snippet);
  }, [searchIndex, query.language, query.field, query.direction, debouncedSearch, metrics]);

  function updateQuery(patch: Partial<QueryState>) {
    setQuery((prev) => {
      const next = { ...prev, ...patch };
      writeUrl(next);
      return next;
    });
  }

  function handleSearch(value: string) {
    setSearchInput(value);
    updateQuery({ search: value });
    window.clearTimeout(debounceTimer.current);
    if (!value) {
      setDebouncedSearch("");
      return;
    }
    debounceTimer.current = window.setTimeout(() => setDebouncedSearch(value), 150);
  }

  function handleSort(field: SortField) {
    setQuery((prev) => {
      const next: QueryState = {
        ...prev,
        field,
        direction:
          prev.field === field
            ? prev.direction === "asc"
              ? "desc"
              : "asc"
            : field === "popular"
              ? "desc"
              : "asc",
      };
      writeUrl(next);
      return next;
    });
  }

  return (
    <div>
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <label className="sr-only" htmlFor="snippet-search">
            Search snippets
          </label>

          <div className={styles["search-input-wrapper"]}>
            <ButtonIcon.search />

            <input
              id="snippet-search"
              type="text"
              autoComplete="off"
              placeholder="Search snippets..."
              value={searchInput}

              onInput={(event) => handleSearch((event.currentTarget as HTMLInputElement).value)}
            />

            {searchInput && (
              <button
                type="button"
                className={`btn ${styles["close-btn"]}`}
                aria-label="Clear search"
                onClick={() => handleSearch("")}>
                <ButtonIcon.close />
              </button>
            )}
          </div>
        </div>

        <div className={styles["toolbar-group"]}>
          <div className={styles["select-wrapper"]}>
            <label className="sr-only" htmlFor="language-filter">
              Language filter select
            </label>
            <select
              name="language-filter"
              id="language-filter"
              autoComplete="off"
              value={query.language}
              onChange={(event) =>
                updateQuery({ language: (event.currentTarget as HTMLSelectElement).value })
              }>
              <option value="">All languages</option>
              {languageOptions.map((option) => (
                <option key={option.extension} value={option.extension}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles["toolbar-group"]}>
            <div role="group" aria-label="Sort snippet group">
              <button
                type="button"
                className="btn"
                aria-label="Sort by title"
                aria-pressed={query.field === "title"}
                title="Title"
                style={{
                  borderRight: 0,
                  borderTopRightRadius: 0,
                  borderBottomRightRadius: 0,
                  backgroundColor: query.field === "title" ? "rgb(39, 39, 42)" : "",
                  color: query.field === "title" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => handleSort("title")}>
                {query.field !== "title" ? (
                  <ButtonIcon.az />
                ) : query.direction === "asc" ? (
                  <ButtonIcon.azdown />
                ) : (
                  <ButtonIcon.azup />
                )}
              </button>
              <button
                type="button"
                className="btn"
                aria-label="Sort by last updated"
                aria-pressed={query.field === "updatedAt"}
                title="Updated at"
                style={{
                  borderLeft: 0,
                  borderRight: 0,
                  borderTopRightRadius: 0,
                  borderBottomRightRadius: 0,
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  backgroundColor: query.field === "updatedAt" ? "rgb(39, 39, 42)" : "",
                  color: query.field === "updatedAt" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => handleSort("updatedAt")}>
                {query.field !== "updatedAt" ? (
                  <ButtonIcon.cal />
                ) : query.direction === "asc" ? (
                  <ButtonIcon.caldown />
                ) : (
                  <ButtonIcon.calup />
                )}
              </button>
              <button
                type="button"
                className="btn"
                aria-label="Sort by popularity"
                aria-pressed={query.field === "popular"}
                title="Popularity"
                style={{
                  borderLeft: 0,
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  backgroundColor: query.field === "popular" ? "rgb(39, 39, 42)" : "",
                  color: query.field === "popular" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => handleSort("popular")}>
                {query.field !== "popular" ? (
                  <ButtonIcon.star />
                ) : query.direction === "desc" ? (
                  <ButtonIcon.starplus />
                ) : (
                  <ButtonIcon.starminus />
                )}
              </button>
            </div>

            <div role="group" aria-label="View toggle group">
              <button
                type="button"
                className="btn"
                style={{
                  borderRight: 0,
                  borderTopRightRadius: 0,
                  borderBottomRightRadius: 0,
                  backgroundColor: query.view === "grid" ? "rgb(39, 39, 42)" : "",
                  color: query.view === "grid" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => updateQuery({ view: "grid" })}>
                <ButtonIcon.grid />
              </button>
              <button
                type="button"
                className="btn"
                style={{
                  borderLeft: 0,
                  borderRight: 0,
                  borderRadius: 0,
                  backgroundColor: query.view === "list" ? "rgb(39, 39, 42)" : "",
                  color: query.view === "list" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => updateQuery({ view: "list" })}>
                <ButtonIcon.list />
              </button>
              <button
                type="button"
                className="btn"
                style={{
                  borderLeft: 0,
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  backgroundColor: query.view === "table" ? "rgb(39, 39, 42)" : "",
                  color: query.view === "table" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => updateQuery({ view: "table" })}>
                <ButtonIcon.table />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div>
        <p
          aria-live="polite"
          className={styles["snippet-length"]}
          style={{
            visibility: formattedSnippets.length > 0 ? "visible" : "hidden",
          }}>
          {formattedSnippets.length} {formattedSnippets.length === 1 ? "snippet" : "snippets"}
          {query.search || query.language ? " found" : ""}
        </p>

        {formattedSnippets.length === 0 ? (
          <div className={styles["empty-state"]}>
            <p>No snippets found.</p>
            <p>Try another search term or language.</p>
          </div>
        ) : query.view === "list" ? (
          <SnippetList snippets={formattedSnippets} />
        ) : query.view === "table" ? (
          <SnippetTable snippets={formattedSnippets} />
        ) : (
          <SnippetGrid snippets={formattedSnippets} />
        )}
      </div>
    </div>
  );
}
