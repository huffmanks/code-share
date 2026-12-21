import { createPortal } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";

import { ToastIcon } from "@/components/preact-icons";

import styles from "@/styles/toast.module.css";

type ToastPosition =
  "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";

type ToastVariant = "default" | "success" | "error";

interface ToastOptions {
  duration?: number;
  position?: ToastPosition;
  variant?: ToastVariant;
}

type ToastItem = {
  id: number;
  message: string;
  position: ToastPosition;
  variant: ToastVariant;
  visible: boolean;
};

const positions: Array<ToastPosition> = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

export function useToast() {
  const [toasts, setToasts] = useState<Array<ToastItem>>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());

  const dismissToast = useCallback((id: number) => {
    const timer = timers.current.get(id);

    if (timer) window.clearTimeout(timer);

    setToasts((current) =>
      current.map((toast) => (toast.id === id ? { ...toast, visible: false } : toast))
    );

    const removeTimer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      timers.current.delete(id);
    }, 300);

    timers.current.set(id, removeTimer);
  }, []);

  const showToast = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const { duration = 3000, position = "top-right", variant = "default" } = options;

      const id = ++nextId.current;

      setToasts((current) => [...current, { id, message, position, variant, visible: false }]);

      requestAnimationFrame(() => {
        setToasts((current) =>
          current.map((toast) => (toast.id === id ? { ...toast, visible: true } : toast))
        );
      });

      const timer = window.setTimeout(() => dismissToast(id), duration);
      timers.current.set(id, timer);

      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    };
  }, []);

  return { showToast, dismissToast, toasts };
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: Array<ToastItem>;
  onDismiss: (id: number) => void;
}) {
  return createPortal(
    <>
      {positions.map((position) => {
        const positionToasts = toasts.filter((toast) => toast.position === position);

        if (positionToasts.length === 0) return null;

        return (
          <div
            key={position}
            className={`${styles["toast-container"]} ${styles[position]}`}
            aria-live="polite"
            aria-relevant="additions">
            {positionToasts.map((toast) => (
              <div
                key={toast.id}
                className={[
                  styles.toast,
                  styles[toast.variant],
                  toast.visible ? styles.visible : "",
                ].join(" ")}
                role={toast.variant === "error" ? "alert" : "status"}
                onClick={() => onDismiss(toast.id)}>
                {(ToastIcon[toast.variant] ?? ToastIcon.default)({})}
                <span>{toast.message}</span>
              </div>
            ))}
          </div>
        );
      })}
    </>,
    document.body
  );
}
