import { memo } from "preact/compat";

import { borderColorVariants, colorVariants } from "@/lib/constants";
import { getVariant } from "@/lib/utils";
import type { SnippetWithHtml } from "@/types";

import { ButtonIcon, LanguageIcon } from "@/components/preact-icons";
import { downloadFile } from "@/components/snippet/download-file";
import { formatRelativeTime } from "@/components/snippet/format-relative-time";
import { getLanguagesInfo } from "@/components/snippet/languages";
import Tabs from "@/components/snippet/tabs";

import styles from "@/styles/grid.module.css";

export default function SnippetGrid({ snippets }: { snippets: SnippetWithHtml[] }) {
  return (
    <div className={styles.grid}>
      {snippets.map((snippet) => (
        <SnippetCard key={snippet.id} snippet={snippet} />
      ))}
    </div>
  );
}

const SnippetCard = memo(function SnippetCard({ snippet }: { snippet: SnippetWithHtml }) {
  const languages = getLanguagesInfo(snippet.data.fragments);

  const time = formatRelativeTime(snippet.data.updatedAt);

  function handleDownload() {
    snippet.data.fragments.map((fragment) => {
      downloadFile(fragment);
    });
  }

  return (
    <article className={styles.card} data-snippet-id={snippet.id}>
      <div className={styles.time}>
        <ButtonIcon.clock />
        <span>{time}</span>
      </div>
      <div className={styles["card-inner"]}>
        <div className={styles["card-inner-header"]}>
          <h2 id={snippet.id} className={styles.title}>
            {snippet.data.title}
          </h2>
          <div className={styles["action-buttons"]}>
            <button
              className="btn"
              style={{ borderRight: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
              onClick={handleDownload}>
              <ButtonIcon.download />
            </button>
            <a
              href={`/snippets/${snippet.id}/`}
              className="btn"
              style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }}>
              <ButtonIcon.external />
            </a>
          </div>
        </div>

        <div className={styles.languages}>
          {languages.map((languageInfo) => {
            const LanguageIconComponent = LanguageIcon[languageInfo.extension];
            return (
              <div className={styles.language} key={`grid_${languageInfo.label}`}>
                {LanguageIconComponent && (
                  <LanguageIconComponent style={{ color: languageInfo.color }} />
                )}
                <span>{languageInfo.label}</span>
              </div>
            );
          })}
        </div>
        <div className={styles.description}>
          <p className="truncate" dangerouslySetInnerHTML={{ __html: snippet.data.description }} />
        </div>
        <div className={styles["tags-container"]}>
          {snippet.data.tags &&
            snippet.data.tags.map((tag: string, index: number) => (
              <div
                key={`grid_${tag}-${index}`}
                className="badge"
                style={{
                  border: `1px solid ${getVariant(borderColorVariants, index)}`,
                  color: getVariant(colorVariants, index),
                }}>
                {tag}
              </div>
            ))}
        </div>
      </div>
      <Tabs fragments={snippet.data.fragments} codeFragments={snippet.codeFragments} />
    </article>
  );
});
