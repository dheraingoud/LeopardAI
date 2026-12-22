"use client";

import { ClerkProvider } from "@clerk/nextjs";
import { dark } from "@clerk/themes";
import { useTheme } from "@/components/theme-provider";

const SHARED = {
  borderRadius: "0.75rem",
  fontFamily: '"Instrument Sans", "Bricolage Grotesque", sans-serif',
};

const ELEMENTS = {
  card: "glass-intense",
  socialButtonsBlockButton: "!bg-wash !border-border hover:!bg-fill !text-foreground",
  formButtonPrimary: "!bg-primary !text-primary-foreground hover:!bg-primary/90 !font-mono",
  footerActionLink: "!text-brand",
  headerTitle: "!text-brand !font-mono",
  headerSubtitle: "!text-muted-foreground !font-mono",
  identityPreviewText: "!text-soft",
  formFieldLabel: "!text-muted-foreground !font-mono !text-xs",
  formFieldInput: "!bg-wash !border-border !text-foreground !font-mono",
  dividerLine: "!bg-fill",
  dividerText: "!text-muted-foreground",
};

const DARK_APPEARANCE = {
  baseTheme: dark,
  variables: {
    ...SHARED,
    colorPrimary: "#ffb400",
    colorBackground: "#14110d",
    colorText: "#f5f5f5",
    colorInputBackground: "rgba(255,255,255,0.035)",
    colorInputText: "#f5f5f5",
  },
  elements: ELEMENTS,
} as const;

const LIGHT_APPEARANCE = {
  baseTheme: undefined,
  variables: {
    ...SHARED,
    colorPrimary: "#d49600",
    colorBackground: "#ffffff",
    colorText: "#171717",
    colorInputBackground: "rgba(0,0,0,0.03)",
    colorInputText: "#171717",
  },
  elements: ELEMENTS,
} as const;

export function DynamicClerkProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { theme } = useTheme();
  // `theme` is "dark" until the provider resolves on mount; default to dark
  // pre-resolution so Clerk renders the dark appearance on first paint —
  // matches the old Zustand store's `theme: "dark"` default.
  const resolved = theme === "light" ? "light" : "dark";
  const appearance = resolved === "light" ? LIGHT_APPEARANCE : DARK_APPEARANCE;

  return (
    <ClerkProvider
      appearance={appearance as any}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInForceRedirectUrl="/app"
      signUpForceRedirectUrl="/app"
      afterSignOutUrl="/"
    >
      {children}
    </ClerkProvider>
  );
}
