import { useState, type FormEvent } from "react";
import { Checkbox } from "../../components/ui/checkbox";
import { Input } from "../../components/ui/input";
import { Field } from "../../components/ui/field";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AuthSplitLayout } from "../../components/brand/AuthSplitLayout";
import { Button } from "../../components/ui/button";
import { ApiError, request } from "./client";
import { useAuth } from "./AuthContext";
import type { OtpChallenge as Challenge, Tokens } from "./types";
import { OtpChallenge, PasswordStrength } from "./OtpChallenge";
export default function AuthPage({
  mode,
  staff = false,
  seller = false,
}: {
  mode: "login" | "register" | "verify" | "forgot";
  staff?: boolean;
  seller?: boolean;
}) {
  const [phoneError, setPhoneError] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [otpId, setOtpId] = useState(""),
    [otpCode, setOtpCode] = useState(""),
    [demoCode, setDemoCode] = useState(""),
    [password, setPassword] = useState(""),
    [challenge, setChallenge] = useState<Challenge | null>(null),
    [phase, setPhase] = useState<"request" | "reset">("request");
  const navigate = useNavigate(),
    location = useLocation(),
    auth = useAuth();
  const state = location.state as {
    otpId?: string;
    challenge?: Challenge;
    staff?: boolean;
    from?: string;
    flow?: "login" | "register";
    seller?: boolean;
    demoCode?: string;
  } | null;
  const pending = challenge?.otpId ?? state?.otpId ?? otpId;
  const destination = (isStaff: boolean) => {
    const from = state?.from ?? "";
    if (seller) return from.startsWith("/seller/") ? from : "/seller";
    return isStaff
      ? from === "/admin" || from.startsWith("/admin/")
        ? from
        : "/admin"
      : from.startsWith("/") &&
          !from.startsWith("//") &&
          !from.startsWith("/admin")
        ? from
        : "/";
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // `noValidate` on the form: native bubbles do not show for autofilled fields, so validate here
    // from the DOM (which has the autofilled values) and say what is wrong.
    const invalid = Array.from(e.currentTarget.elements).find(
      (el): el is HTMLInputElement =>
        el instanceof HTMLInputElement && !el.checkValidity(),
    );
    if (invalid) {
      setError(
        invalid.validity.valueMissing
          ? "Fill in all required fields."
          : invalid.validationMessage || "Check the highlighted field.",
      );
      invalid.focus();
      return;
    }
    setBusy(true);
    setPhoneError("");
    setError("");
    const form = new FormData(e.currentTarget);
    let responseDemoCode = "";
    try {
      if (mode === "login") {
        const result = await request<
          Tokens | ({ otpRequired: true } & Challenge)
        >("/auth/login", {
          method: "POST",
          body: JSON.stringify({
            login: form.get("login"),
            password: form.get("password"),
          }),
          onMockOtp: (code) => {
            responseDemoCode = code;
            setDemoCode(code);
          },
        });
        if ("otpRequired" in result) {
          navigate(
            seller ? "/seller/verify" : staff ? "/admin/verify" : "/verify-otp",
            {
              state: {
                otpId: result.otpId,
                challenge: result,
                staff,
                from: state?.from,
                flow: "login",
                demoCode: responseDemoCode,
              },
            },
          );
          return;
        }
        if (
          staff
            ? !result.user.roles.some((r) =>
                ["ADMIN", "FINANCE", "SUPPORT"].includes(r),
              )
            : seller
              ? !result.user.roles.includes("SELLER_OWNER")
              : !result.user.roles.includes("SHOPPER")
        )
          throw new Error("This account cannot access this area.");
        auth.signIn(result);
        navigate(seller ? destination(false) : destination(staff), {
          replace: true,
        });
      } else if (mode === "register") {
        const result = await request<Challenge>("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            phone: form.get("phone"),
            password: form.get("password"),
          }),
          onMockOtp: (code) => {
            responseDemoCode = code;
            setDemoCode(code);
          },
        });
        navigate("/verify-otp", {
          state: {
            otpId: result.otpId,
            challenge: result,
            flow: "register",
            demoCode: responseDemoCode,
          },
        });
      } else if (mode === "verify") {
        if (!pending) throw new Error("Start registration or sign in again.");
        const result = await request<Tokens>("/auth/otp/verify", {
          method: "POST",
          body: JSON.stringify({ otpId: pending, code: form.get("code") }),
        });
        const staffFlow = staff || state?.staff === true;
        const sellerFlow = seller || state?.seller === true;
        if (
          staffFlow
            ? !result.user.roles.some((r) =>
                ["ADMIN", "FINANCE", "SUPPORT"].includes(r),
              )
            : sellerFlow
              ? !result.user.roles.includes("SELLER_OWNER")
              : !result.user.roles.includes("SHOPPER")
        )
          throw new Error("This account cannot access this area.");
        auth.signIn(result);
        navigate(sellerFlow ? destination(false) : destination(staffFlow), {
          replace: true,
        });
      } else if (phase === "request") {
        const result = await request<Challenge>("/auth/password/forgot", {
          method: "POST",
          body: JSON.stringify({ phone: form.get("phone") }),
          onMockOtp: setDemoCode,
        });
        setOtpId(result.otpId);
        setChallenge(result);
        setPhase("reset");
      } else {
        await request<void>("/auth/password/reset", {
          method: "POST",
          body: JSON.stringify({
            otpId: challenge?.otpId ?? otpId,
            code: form.get("code"),
            newPassword: form.get("password"),
          }),
        });
        navigate("/login", { replace: true });
      }
    } catch (e) {
      if (mode === "register" && e instanceof ApiError && e.status === 409)
        setPhoneError(e.message);
      else if (
        mode === "login" &&
        e instanceof ApiError &&
        e.status === 423 &&
        Number.isSafeInteger(e.retryAfterSeconds) &&
        (e.retryAfterSeconds ?? 0) > 0
      )
        setError(
          "Account locked. Try again in " + e.retryAfterSeconds + " seconds.",
        );
      else setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  // Already signed in: the sign-in page has nothing to do, so go to that account's own home.
  if (mode === "login" && auth.user) {
    const roles = auth.user.roles;
    const from = state?.from ?? "";
    const target = roles.some((r) =>
      ["ADMIN", "FINANCE", "SUPPORT"].includes(r),
    )
      ? from.startsWith("/admin/")
        ? from
        : "/admin"
      : roles.some((r) => r.startsWith("SELLER_"))
        ? from.startsWith("/seller/")
          ? from
          : "/seller"
        : from.startsWith("/") &&
            !from.startsWith("//") &&
            !from.startsWith("/admin") &&
            !from.startsWith("/seller")
          ? from
          : "/";
    return <Navigate to={target} replace />;
  }
  const title = seller
    ? mode === "verify"
      ? "Verify seller sign-in"
      : "Seller sign in"
    : staff
      ? mode === "verify"
        ? "Verify staff sign-in"
        : "Staff sign in"
      : mode === "login"
        ? "Sign in"
        : mode === "register"
          ? "Create account"
          : mode === "verify"
            ? "Verify your phone"
            : "Reset password";
  return (
    <AuthSplitLayout
      audience={seller ? "seller" : staff || state?.staff ? "staff" : "shopper"}
    >
      <div className="mx-auto max-w-[440px]">
        <h1 className="text-h2 font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Demo environment</p>
        <form onSubmit={submit} noValidate className="mt-6 space-y-4">
          {mode === "login" && (
            <Field
              label={
                staff
                  ? "Staff login"
                  : seller
                    ? "Seller login"
                    : "Phone or email"
              }
            >
              <Input
                required
                name="login"
                fieldSize="lg"
                // The shopper, seller and staff forms share one origin, so a saved credential of
                // another role would be filled in here; keep the browser from doing that.
                autoComplete="off"
              />
            </Field>
          )}
          {(mode === "register" ||
            (mode === "forgot" && phase === "request")) && (
            <Field
              label="Phone"
              error={phoneError && <span role="alert">{phoneError}</span>}
            >
              <Input
                required
                name="phone"
                onChange={() => setPhoneError("")}
                fieldSize="lg"
                inputMode="tel"
                autoComplete="tel"
              />
            </Field>
          )}
          {(mode === "login" ||
            mode === "register" ||
            (mode === "forgot" && phase === "reset")) && (
            <div className="space-y-1.5">
              <Field label={phase === "reset" ? "New password" : "Password"}>
                <Input
                  required
                  minLength={mode === "login" ? 1 : 8}
                  name="password"
                  type="password"
                  fieldSize="lg"
                  // Uncontrolled: a browser-autofilled value reaches the DOM without a React
                  // change event, and a controlled `value=""` would hide it from the form.
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </Field>
              {mode !== "login" && <PasswordStrength value={password} />}
            </div>
          )}
          {(mode === "verify" || (mode === "forgot" && phase === "reset")) &&
            (challenge ?? state?.challenge) && (
              <OtpChallenge
                challenge={challenge ?? state!.challenge!}
                onChange={(next) => {
                  setChallenge(next);
                  setOtpId(next.otpId);
                  setError("");
                }}
                onDemoCodeChange={setDemoCode}
                code={otpCode}
                onCodeChange={setOtpCode}
                onExpired={() => {
                  if (mode === "forgot") {
                    setPhase("request");
                    setChallenge(null);
                    setOtpId("");
                  } else {
                    navigate(
                      state?.flow === "register"
                        ? "/register"
                        : staff || state?.staff
                          ? "/admin/login"
                          : "/login",
                      { replace: true },
                    );
                  }
                }}
              />
            )}
          {(demoCode || state?.demoCode) &&
            (mode === "verify" || (mode === "forgot" && phase === "reset")) && (
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Demo code: {demoCode || state?.demoCode} ·{" "}
                <Button
                  type="button"
                  className="h-auto bg-transparent p-0 align-baseline text-primary underline"
                  onClick={() => setOtpCode(demoCode || state?.demoCode || "")}
                >
                  Fill
                </Button>
              </p>
            )}
          {mode === "register" && (
            <Checkbox required label="I accept the demo terms." />
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Please wait…" : title}
          </Button>
        </form>
        {seller && (
          <Link
            className="mt-5 inline-block text-sm text-primary"
            to="/seller/onboarding"
            state={{ from: "/seller/onboarding" }}
          >
            Register as seller
          </Link>
        )}
        {!staff && !seller && (
          <div className="mt-5 flex flex-wrap gap-4 text-sm">
            <Link className="text-primary" to="/login">
              Sign in
            </Link>
            <Link className="text-primary" to="/register">
              Register
            </Link>
            <Link className="text-primary" to="/forgot-password">
              Forgot password
            </Link>
          </div>
        )}
      </div>
    </AuthSplitLayout>
  );
}
