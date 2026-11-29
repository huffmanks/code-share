import { ButtonIcon } from "@/components/preact-icons";
import SnippetGrid from "@/components/snippet/grid";
import { getLanguagesInfo, languageMap } from "@/components/snippet/languages";
import SnippetList from "@/components/snippet/list";
import {
  buildSnippetSearchIndex,
  getInitialQuery,
  getSnippetSearchScore,
  type QueryState,
} from "@/components/snippet/search-snippets";
import SnippetTable from "@/components/snippet/table";
import styles from "@/styles/index.module.css";
import type { SnippetWithHtml, SortDirection, SortField } from "@/types";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

interface SnippetContainerProps {
  snippets: SnippetWithHtml[];
}

export default function SnippetContainer({ snippets }: SnippetContainerProps) {
  const [initialized, setInitialized] = useState(false);
  const [query, setQuery] = useState<QueryState>(() => getInitialQuery(""));
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const debounceTimer = useRef<number | undefined>(undefined);

  const searchIndex = useMemo(() => buildSnippetSearchIndex(snippets), [snippets]);

  const languageOptions = useMemo(() => {
    const fragments = snippets.flatMap((snippet) => snippet.data.fragments);

    return getLanguagesInfo(fragments.sort((a, b) => a.language.localeCompare(b.language)));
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

        const aValue =
          query.field === "title"
            ? a.snippet.data.title.toLowerCase()
            : new Date(a.snippet.data.updatedAt).getTime();

        const bValue =
          query.field === "title"
            ? b.snippet.data.title.toLowerCase()
            : new Date(b.snippet.data.updatedAt).getTime();

        if (aValue < bValue) {
          return query.direction === "asc" ? -1 : 1;
        }

        if (aValue > bValue) {
          return query.direction === "asc" ? 1 : -1;
        }

        return 0;
      })
      .map(({ snippet }) => snippet);
  }, [searchIndex, query.language, query.field, query.direction, debouncedSearch]);

  function handleSearch(value: string) {
    setSearchInput(value);
    updateQuery("search", value);

    window.clearTimeout(debounceTimer.current);

    if (!value) {
      setDebouncedSearch("");
      return;
    }

    debounceTimer.current = window.setTimeout(() => {
      setDebouncedSearch(value);
    }, 150);
  }

  function updateUrl(nextQuery: QueryState) {
    const params = new URLSearchParams(window.location.search);

    const entries = Object.entries(nextQuery) as [keyof QueryState, string][];

    for (const [key, value] of entries) {
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
    }

    const searchParams = params.toString();

    window.history.replaceState(
      window.history.state,
      "",
      searchParams ? `${window.location.pathname}?${searchParams}` : window.location.pathname
    );
  }

  function updateQuery<K extends keyof QueryState>(key: K, value: QueryState[K]) {
    const nextQuery: QueryState = {
      ...query,
      [key]: value,
    };

    setQuery(nextQuery);
    updateUrl(nextQuery);
  }

  function handleSort(field: SortField) {
    const direction: SortDirection =
      query.field === field ? (query.direction === "asc" ? "desc" : "asc") : "asc";

    const nextQuery: QueryState = {
      ...query,
      field,
      direction,
    };

    setQuery(nextQuery);
    updateUrl(nextQuery);
  }

  useEffect(() => {
    const initialQuery = getInitialQuery();

    setQuery(initialQuery);
    setSearchInput(initialQuery.search);
    setDebouncedSearch(initialQuery.search);
    setInitialized(true);
  }, []);

  return (
    <div style={{ visibility: initialized ? "visible" : "hidden" }}>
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
              value={query.language}
              onChange={(event) =>
                updateQuery("language", (event.currentTarget as HTMLSelectElement).value)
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
                className="btn"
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
                className="btn"
                style={{
                  borderLeft: 0,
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
            </div>

            <div role="group" aria-label="View toggle group">
              <button
                className="btn"
                style={{
                  borderRight: 0,
                  borderTopRightRadius: 0,
                  borderBottomRightRadius: 0,
                  backgroundColor: query.view === "grid" ? "rgb(39, 39, 42)" : "",
                  color: query.view === "grid" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => updateQuery("view", "grid")}>
                <ButtonIcon.grid />
              </button>
              <button
                className="btn"
                style={{
                  borderLeft: 0,
                  borderRight: 0,
                  borderRadius: 0,
                  backgroundColor: query.view === "list" ? "rgb(39, 39, 42)" : "",
                  color: query.view === "list" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => updateQuery("view", "list")}>
                <ButtonIcon.list />
              </button>
              <button
                className="btn"
                style={{
                  borderLeft: 0,
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  backgroundColor: query.view === "table" ? "rgb(39, 39, 42)" : "",
                  color: query.view === "table" ? "var(--sl-color-accent-high)" : "",
                }}
                onClick={() => updateQuery("view", "table")}>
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
            visibility: initialized && formattedSnippets.length > 0 ? "visible" : "hidden",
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
