import { SettingsInput } from "@/components/settings/input";
import { SettingsSelect } from "@/components/settings/select";
import { ToastViewport, useToast } from "@/components/toast";
import { defaultSettingsFormValues, LS_SETTINGS_KEY, settingsFormFields } from "@/lib/constants";
import { getStoredValues } from "@/lib/local-storage";
import styles from "@/styles/settings-form.module.css";
import type { SettingsForm } from "@/types";
import { useEffect, useRef, useState } from "preact/hooks";

type PendingPath = {
  name: keyof SettingsForm;
  value: string;
};

export function SettingsForm({ pageDescription }: { pageDescription: string }) {
  const [settings, setSettings] = useState<SettingsForm>(() =>
    getStoredValues(LS_SETTINGS_KEY, defaultSettingsFormValues)
  );
  const [pendingPaths, setPendingPaths] = useState<PendingPath[]>([]);
  const [pendingPathIndex, setPendingPathIndex] = useState(0);

  const { showToast, dismissToast, toasts } = useToast();

  const dialogRef = useRef<HTMLDialogElement>(null);

  function saveSettings(values: SettingsForm) {
    try {
      const settingsToStore = settingsFormFields.reduce((acc, field) => {
        acc[field.name] = values[field.name] || field.defaultValue;
        return acc;
      }, {} as SettingsForm);

      localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settingsToStore));
      setSettings(settingsToStore);

      showToast("Settings saved successfully.", { variant: "success" });
    } catch (_error) {
      showToast("Failed to save settings.", { variant: "error" });
    }
  }

  function handleSubmit(event: Event) {
    event.preventDefault();
    event.stopPropagation();

    const pathsToCheck = settingsFormFields
      .filter((field) => field.isPath)
      .filter((field) => String(settings[field.name]).startsWith("~/"))
      .map((field) => ({
        name: field.name,
        value: String(settings[field.name]),
      }));

    if (pathsToCheck.length === 0) {
      saveSettings(settings);
      return;
    }

    setPendingPaths(pathsToCheck);
    setPendingPathIndex(0);
  }

  function handlePathChoice(convert: boolean) {
    const currentPath = pendingPaths[pendingPathIndex];

    if (!currentPath) return;

    const nextSettings = {
      ...settings,
      [currentPath.name]: convert ? currentPath.value.replace(/^~/, "$HOME") : currentPath.value,
    };

    setSettings(nextSettings);

    if (pendingPathIndex === pendingPaths.length - 1) {
      setPendingPaths([]);
      setPendingPathIndex(0);
      saveSettings(nextSettings);
      return;
    }

    setPendingPathIndex((prev) => prev + 1);
  }

  const uniqueSlugs = [...new Set(settingsFormFields.map((f) => f.categorySlug))];

  const sections = uniqueSlugs.map((slug) => {
    const field = settingsFormFields.find((f) => f.categorySlug === slug);
    return {
      slug,
      category: field?.category || "General",
    };
  });

  const currentPath = pendingPaths[pendingPathIndex];

  useEffect(() => {
    function scrollToHash() {
      const id = decodeURIComponent(window.location.hash.slice(1));

      if (!id) return;

      document.getElementById(id)?.scrollIntoView();
    }

    requestAnimationFrame(scrollToHash);
    window.addEventListener("hashchange", scrollToHash);

    return () => {
      window.removeEventListener("hashchange", scrollToHash);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (currentPath && !dialog.open) {
      dialog.showModal();
    } else if (!currentPath && dialog.open) {
      dialog.close();
    }
  }, [currentPath]);

  return (
    <div>
      <p className={styles["page-description"]}>{pageDescription}</p>
      <form className={styles.form} onSubmit={handleSubmit}>
        {sections.map((section) => (
          <section key={section.slug} className={styles.section}>
            <h3 id={section.slug} className={styles["section-title"]}>
              {section.category}
            </h3>
            {settingsFormFields
              .filter((f) => f.category === section.category)
              .map((field) => (
                <div key={field.id} className={styles["form-item"]}>
                  {field.selectOptions ? (
                    <SettingsSelect field={field} settings={settings} setSettings={setSettings} />
                  ) : (
                    <SettingsInput field={field} settings={settings} setSettings={setSettings} />
                  )}
                </div>
              ))}
          </section>
        ))}

        <div className={styles["form-actions"]}>
          <button className={`${styles.btn} ${styles.save}`} type="submit">
            Save
          </button>
        </div>
      </form>

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        onClose={() => {
          setPendingPaths([]);
          setPendingPathIndex(0);
        }}>
        {currentPath && (
          <>
            <h3>Path expansion</h3>

            <p className={styles["path-description"]}>
              This path starts with <code>~/</code>. Use <code>$HOME</code> instead?
            </p>

            <p className={styles["path-preview"]}>
              <code>{currentPath.value}</code>
              {" → "}
              <code>{currentPath.value.replace(/^~/, "$HOME")}</code>
            </p>

            <div className={styles["dialog-actions"]}>
              <button type="button" className={styles.btn} onClick={() => handlePathChoice(true)}>
                Expand
              </button>

              <button
                type="button"
                className={`${styles.btn} ${styles["btn-danger"]}`}
                onClick={() => handlePathChoice(false)}>
                Keep
              </button>

              <button
                type="button"
                className={`${styles.btn} ${styles["btn-secondary"]}`}
                onClick={() => dialogRef.current?.close()}>
                Cancel
              </button>
            </div>

            {pendingPaths.length > 1 && (
              <p className={styles["dialog-progress"]}>
                {pendingPathIndex + 1} of {pendingPaths.length}
              </p>
            )}
          </>
        )}
      </dialog>

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
