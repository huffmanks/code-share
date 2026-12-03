import { EMPTY_METRICS, LS_SNIPPET_METRICS_KEY } from "@/lib/constants";
import { getStoredValues, setStoredValues } from "@/lib/local-storage";
import type { SnippetMetricsStore } from "@/types";

let initialized = false;

function recordCopy(snippetId: string): void {
  try {
    const metrics = getStoredValues<SnippetMetricsStore>(LS_SNIPPET_METRICS_KEY, {});
    const current = metrics[snippetId] ?? EMPTY_METRICS;

    metrics[snippetId] = {
      copyCount: (current?.copyCount ?? 0) + 1,
      lastCopiedAt: Date.now(),
    };

    setStoredValues(LS_SNIPPET_METRICS_KEY, metrics);
  } catch {}
}

export function initializeSnippetCopy(): void {
  if (initialized) return;

  initialized = true;

  document.addEventListener(
    "click",
    async (event) => {
      if (!(event.target instanceof Element)) return;

      const button = event.target.closest<HTMLButtonElement>("button[data-code]");
      if (!button) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      const code = button.dataset.code;
      if (code === undefined) return;

      const liveRegion = button
        .closest(".copy")
        ?.querySelector<HTMLElement>('[aria-live="polite"]');

      try {
        await navigator.clipboard.writeText(code);

        if (liveRegion) {
          const feedback = document.createElement("div");
          feedback.className = "feedback show";
          feedback.textContent = button.dataset.copied ?? "Copied!";

          liveRegion.replaceChildren(feedback);

          window.setTimeout(() => {
            feedback.remove();
          }, 2000);
        }

        const snippetId = button.closest<HTMLElement>("[data-snippet-id]")?.dataset.snippetId;
        if (snippetId) recordCopy(snippetId);
      } catch {
        if (liveRegion) {
          liveRegion.textContent = "Copy failed";
        }
      }
    },
    true
  );
}
