"use client";

import { Toaster } from "sonner";
import { useTheme } from "@/components/theme-provider";

export function ThemeToaster() {
  const { theme } = useTheme();
  // Theme resolves on mount; default to dark pre-mount (leopard default).
  const resolved = theme === "light" ? "light" : "dark";

  return (
    <Toaster
      theme={resolved}
      position="bottom-right"
      toastOptions={{
        style: {
          background: "var(--popover)",
          border: "1px solid var(--border)",
          color: "var(--foreground)",
          fontFamily: '"Instrument Sans", "Bricolage Grotesque", sans-serif',
        },
      }}
    />
  );
}
