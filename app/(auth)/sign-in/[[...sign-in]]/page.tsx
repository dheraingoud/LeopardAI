import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex flex-col items-center justify-center gap-4">
      <SignIn
        appearance={{
          elements: {
            rootBox: "mx-auto",
            card: "glass-intense !shadow-none",
            headerTitle:
              "font-signature !text-[26px] !text-brand text-glow-amber !whitespace-nowrap",
            headerSubtitle:
              "!text-muted-foreground !font-mono !text-[13px]",
            socialButtonsBlockButton:
              "!bg-wash !border-border hover:!bg-fill !text-foreground !font-mono !text-sm",
            formFieldLabel: "!font-mono !text-xs !text-muted-foreground",
            formFieldInput:
              "!bg-wash !border-border !font-mono focus-visible:!ring-ring/40",
            formButtonPrimary:
              "!bg-primary !text-primary-foreground hover:!bg-primary/90 !font-body !text-sm active:!scale-[0.98] !transition-all",
            footer: "!hidden",
            dividerLine: "!bg-fill",
            dividerText: "!font-mono !text-muted-foreground",
          },
        }}
        routing="path"
        path="/sign-in"
        signUpUrl="/sign-up"
        forceRedirectUrl="/app"
        fallbackRedirectUrl="/app"
      />
      {/* Required for Clerk bot protection / Smart CAPTCHA */}
      <div id="clerk-captcha" />
    </div>
  );
}
