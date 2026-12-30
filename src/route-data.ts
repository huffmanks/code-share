import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";

import { getBackupScriptHeadings } from "@/lib/component-headings";

type Heading = {
  depth: number;
  slug: string;
  text: string;
};

type TocItem = Heading & {
  children: TocItem[];
};

const docsDirectory = resolve(process.cwd(), "src/content/docs");

function getContentSource(id: string): string | undefined {
  const contentId = id.replace(/\.(md|mdx)$/i, "");

  for (const extension of [".mdx", ".md"]) {
    const path = resolve(docsDirectory, `${contentId}${extension}`);

    if (!path.startsWith(`${docsDirectory}${sep}`)) return undefined;
    if (existsSync(path)) return readFileSync(path, "utf8");
  }
}

function getBackupScriptPosition(source: string): number | undefined {
  const importMatch = source.match(
    /import\s+([A-Za-z_$][\w$]*)\s+from\s+["'][^"']*\/backup-script\.astro["']/
  );

  if (!importMatch) return undefined;

  const componentName = importMatch[1];
  const componentMatch = new RegExp(`<${componentName}\\b`).exec(source);

  return componentMatch?.index;
}

function countMarkdownHeadings(source: string): number {
  let count = 0;
  let fence: string | undefined;

  for (const line of source.split(/\r?\n/)) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);

    if (fenceMatch) {
      if (!fence) {
        fence = fenceMatch[1][0];
      } else if (fenceMatch[1][0] === fence) {
        fence = undefined;
      }

      continue;
    }

    if (!fence && /^\s{0,3}#{1,6}\s+/.test(line)) {
      count++;
    }
  }

  return count;
}

function hasPostgresDatabases(source: string, componentPosition: number): boolean {
  const componentStart = source.indexOf("<", componentPosition);
  const componentEnd = source.indexOf("/>", componentStart);
  const component = source.slice(componentStart, componentEnd + 2);

  return /type\s*:\s*["']postgres["']/.test(component);
}

function buildTocItems(headings: Heading[], minDepth: number, maxDepth: number): TocItem[] {
  const items: TocItem[] = [];
  const parents: TocItem[] = [];

  for (const heading of headings) {
    if (heading.depth < minDepth || heading.depth > maxDepth) continue;

    const item: TocItem = {
      ...heading,
      children: [],
    };

    while (parents.length && parents[parents.length - 1].depth >= item.depth) {
      parents.pop();
    }

    const parent = parents[parents.length - 1];

    if (parent) {
      parent.children.push(item);
    } else {
      items.push(item);
    }

    parents.push(item);
  }

  return items;
}

export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  const source = getContentSource(route.entry.id);

  if (!source) return;

  const componentPosition = getBackupScriptPosition(source);

  if (componentPosition === undefined) return;

  const headings = getBackupScriptHeadings({
    postgres: hasPostgresDatabases(source, componentPosition),
  });
  const existingSlugs = new Set(route.headings.map(({ slug }) => slug));
  const additions = headings.filter(({ slug }) => !existingSlugs.has(slug));

  if (!additions.length) return;

  const insertionIndex = Math.min(
    countMarkdownHeadings(source.slice(0, componentPosition)),
    route.headings.length
  );

  route.headings.splice(insertionIndex, 0, ...additions);

  if (!route.toc) return;

  route.toc.items = buildTocItems(
    route.headings,
    route.toc.minHeadingLevel,
    route.toc.maxHeadingLevel
  );
});
