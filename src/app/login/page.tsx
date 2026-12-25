"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Loader2, Sparkles, UserCheck, Utensils } from "lucide-react";

type AuthMode = "signin" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const endpoint = mode === "signin" ? "/api/auth/login" : "/api/auth/signup";
      const payload =
        mode === "signin" ? { email, password } : { name, email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? "Authentication failed.");
        return;
      }
      router.push("/profile");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const continueAsGuest = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/guest", { method: "POST" });
      if (!res.ok) {
        setError("Could not start guest session.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F5] px-4 py-10 text-[#1C1917]">
      <Link href="/" className="mb-6 flex items-center gap-3">
        <img
          src="/images/twiggy-genie-logo.jpg"
          alt="Twiggy Genie"
          className="h-12 w-12 rounded-2xl border border-[var(--border-hairline)] bg-white object-contain p-0.5 shadow-sm"
        />
        <div>
          <span className="font-serif text-2xl font-bold leading-none">Twiggy Genie</span>
          <span className="block text-[11px] font-medium text-[#78716C]">
            Personal Food &amp; Grocery Companion
          </span>
        </div>
      </Link>

      <div className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-white p-7 shadow-sm">
        <div className="mb-5 grid grid-cols-2 rounded-xl bg-[#F5F2EC] p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "signin" ? "bg-white text-[#1C1917] shadow-xs" : "text-[#78716C]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "signup" ? "bg-white text-[#1C1917] shadow-xs" : "text-[#78716C]"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                Full name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#57534E]">
              Email address
            </label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#57534E]">
              Password
            </label>
            <div className="relative">
              <input
                required
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "signup" ? "Minimum 8 characters" : "Enter password"}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#57534E]">
                Confirm password
              </label>
              <input
                required
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#EA580C] focus:bg-white"
              />
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#EA580C] py-2.5 text-sm font-bold text-white transition hover:bg-[#C2410C] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "signin" ? "Sign In" : "Create Account"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-[11px] text-[#78716C]">
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
          <span>or</span>
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void continueAsGuest()}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[#FAF8F5] py-2.5 text-sm font-semibold text-[#1C1917] transition hover:border-[#EA580C] hover:text-[#EA580C]"
        >
          <UserCheck className="h-4 w-4" />
          Continue as Guest (7-day isolated session)
        </button>

        <div className="mt-5 rounded-2xl bg-[#FFF7ED] p-3 text-[11px] text-[#9A3412]">
          <p className="inline-flex items-center gap-1 font-bold">
            <Sparkles className="h-3.5 w-3.5 text-[#EA580C]" />
            Competition Judge Demo Account
          </p>
          <p className="mt-0.5 text-[#78716C]">
            Use the judge email & password provided in the competition README to explore pre-seeded demo Taste DNA and order history.
          </p>
        </div>
      </div>
    </div>
  );
}
