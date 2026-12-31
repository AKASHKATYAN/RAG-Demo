"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";
import { ApiError, getAccessToken, login } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    const existingToken = getAccessToken();
    if (existingToken) {
      router.replace("/");
      return;
    }
    setIsCheckingAuth(false);
  }, [router]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your work email and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      await login(trimmedEmail, password);
      router.replace("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Unable to sign in. Please try again.");
      }
      setIsSubmitting(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <main className="min-h-screen bg-bg flex items-center justify-center px-4">
        <Loader2 className="h-5 w-5 animate-spin text-muted" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px] flex flex-col items-center">
        {/* Logo */}
        <div
          className="h-11 w-11 rounded-[12px] bg-accent flex items-center justify-center shadow-[var(--shadow-soft)] mb-5"
          aria-hidden="true"
        >
          <ShieldCheck className="h-6 w-6 text-on-accent" strokeWidth={2} />
        </div>

        {/* Heading & Subtitle */}
        <h1 className="font-serif text-[30px] leading-[1.2] font-medium tracking-[-0.015em] text-text text-center">
          Policy Copilot
        </h1>
        <p className="mt-2 text-[14px] text-muted text-center">
          Answers from your company&apos;s approved policies
        </p>

        {/* Login Card */}
        <div className="mt-8 w-full rounded-[16px] bg-card border border-border px-[28px] py-7 shadow-[var(--shadow-soft)]">
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* Work email */}
            <div>
              <label
                htmlFor="email"
                className="block text-[13px] font-medium text-text mb-2"
              >
                Work email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                disabled={isSubmitting}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full h-[42px] rounded-[10px] bg-bg border border-border px-3.5 text-[14px] text-text placeholder:text-muted/70 outline-none transition-colors focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="password"
                className="block text-[13px] font-medium text-text mb-2"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  disabled={isSubmitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full h-[42px] rounded-[10px] bg-bg border border-border pl-3.5 pr-10 text-[14px] text-text placeholder:text-muted/70 outline-none transition-colors focus:border-accent focus:ring-1 focus:ring-accent disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isSubmitting}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-[6px] text-muted hover:text-text transition-colors disabled:opacity-50"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.8} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.8} />
                  )}
                </button>
              </div>
            </div>

            {/* Inline error */}
            {error && (
              <div
                role="alert"
                className="rounded-[10px] bg-warning-bg border border-warning-border px-3.5 py-2.5 text-[13px] text-warning-text leading-snug"
              >
                {error}
              </div>
            )}

            {/* Submit button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-[42px] mt-1 rounded-[10px] bg-accent text-on-accent text-[14px] font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 active:opacity-85 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                "Sign in"
              )}
            </button>
          </form>
        </div>

        {/* Footer note */}
        <div className="mt-5 flex items-center justify-center gap-1.5 text-[12.5px] text-muted">
          <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>Access is managed by your organization admin.</span>
        </div>
      </div>
    </main>
  );
}