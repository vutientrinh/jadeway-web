import { useState, type FormEvent } from "react";
import { Checkbox } from "../../components/ui/checkbox";
import { Input } from "../../components/ui/input";
import { Field } from "../../components/ui/field";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Big from "big.js";
import {
  Calendar,
  Check,
  ChevronLeft,
  Lock,
  MapPin,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Illustration } from "../../components/brand/Illustration";
import { InfoCard, InfoLine, WithAside } from "../../components/InfoCard";
import { Meter } from "../../components/ui/meter";
import { ConfirmDialog, ErrorState, Money } from "../../components/shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { request } from "./client";
import { useAuth } from "./AuthContext";
import { PasswordStrength } from "./OtpChallenge";
import type { Address, User, Wallet } from "./types";

type AccountSection = "profile" | "addresses" | "verification";
type AddressInput = {
  recipient: string;
  phone: string;
  address: string;
  isDefault: boolean;
};
type AddressMutation = {
  id?: string;
  method: "POST" | "PUT" | "DELETE";
  body: Partial<AddressInput>;
};
const accountSections: { id: AccountSection; label: string; to: string }[] = [
  { id: "profile", label: "Profile", to: "/me/profile" },
  { id: "addresses", label: "Addresses", to: "/me/addresses" },
  { id: "verification", label: "Verification", to: "/me/verify" },
];
/** "0900000001" -> "090•••••01": enough to recognise it, not enough to read it out. */
function maskPhone(value: string) {
  return value.length > 5
    ? `${value.slice(0, 3)}${"•".repeat(value.length - 5)}${value.slice(-2)}`
    : value;
}
function fullAddress(value: string) {
  const [street = "", ward = "", district = "", ...province] = value
    .split(",")
    .map((part) => part.trim());
  return {
    street: value.includes(",") ? street : value,
    ward,
    district,
    province: province.join(", "),
  };
}
/** Sub-page chrome: links (not state) so Back works; "‹ Account" below 768 px. */
function AccountNav({ active }: { active: AccountSection }) {
  const current = accountSections.find((section) => section.id === active);
  return (
    <>
      <Link
        to="/me"
        className="inline-flex min-h-11 items-center gap-1 text-sm text-primary md:hidden"
      >
        <ChevronLeft size={18} aria-hidden="true" />
        Account
      </Link>
      <nav
        aria-label="Account"
        className="hidden border-b border-border md:block"
      >
        <ul className="flex gap-2">
          {accountSections.map((section) => (
            <li key={section.id}>
              <Link
                to={section.to}
                aria-current={section.id === active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${section.id === active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <h1 className="text-2xl font-semibold">{current?.label}</h1>
    </>
  );
}

export default function Account({
  section: activeSection,
}: {
  section: AccountSection;
}) {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();
  const [profileName, setProfileName] = useState(user?.fullName ?? "");
  const [profileEmail, setProfileEmail] = useState(user?.email ?? "");
  const [editing, setEditing] = useState<Address | null>(null);
  const [addressDialogOpen, setAddressDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [profileError, setProfileError] = useState("");
  const [addressError, setAddressError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const addresses = useQuery({
    queryKey: ["me", "addresses"],
    queryFn: () => request<Address[]>("/me/addresses"),
    enabled: activeSection === "addresses",
  });
  const wallet = useQuery({
    queryKey: ["wallet", "me"],
    queryFn: () => request<Wallet>("/wallets/me"),
    enabled: activeSection === "verification" && (user?.kycTier ?? 0) > 0,
  });
  const profileMutation = useMutation({
    mutationFn: (body: { fullName: string; email: string }) =>
      request<User>("/me/profile", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    onSuccess: (updated) => {
      setUser(updated);
      setProfileError("");
      toast.success("Profile saved.");
    },
    onError: (error) => setProfileError(error.message),
    meta: { suppressSuccessToast: true },
  });
  const addressMutation = useMutation({
    mutationFn: ({ id, method, body }: AddressMutation) =>
      request<Address | undefined>(
        id ? `/me/addresses/${id}` : "/me/addresses",
        {
          method,
          body: method === "DELETE" ? undefined : JSON.stringify(body),
        },
      ),
    onSuccess: (_result, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["me", "addresses"] });
      setAddressDialogOpen(false);
      setEditing(null);
      setAddressError("");
      toast.success(
        variables.method === "DELETE"
          ? "Address deleted."
          : variables.body.isDefault
            ? "Default address saved."
            : "Address saved.",
      );
    },
    onError: (error) => setAddressError(error.message),
    meta: { suppressSuccessToast: true },
  });
  const passwordMutation = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      request<void>("/me/password", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError("");
      toast.success("Password updated.");
    },
    onError: (error) => setPasswordError(error.message),
    meta: { suppressSuccessToast: true },
  });
  const verificationMutation = useMutation({
    mutationFn: (body: {
      fullName: string;
      dateOfBirth: string;
      idNumber: string;
    }) =>
      request<User>("/me/kyc/tier1", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: (updated) => {
      setUser(updated);
      toast.success("Identity verified.");
    },
    meta: { suppressSuccessToast: true },
  });

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError("");
    profileMutation.mutate({
      fullName: profileName.trim(),
      email: profileEmail.trim(),
    });
  }
  function submitAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const address = ["street", "ward", "district", "province"]
      .map((field) => String(form.get(field) ?? "").trim())
      .filter(Boolean)
      .join(", ");
    const body: AddressInput = {
      recipient: String(form.get("recipient") ?? "").trim(),
      phone: String(form.get("phone") ?? "").trim(),
      address,
      isDefault: form.get("isDefault") === "on",
    };
    setAddressError("");
    addressMutation.mutate({
      id: editing?.id,
      method: editing ? "PUT" : "POST",
      body,
    });
  }
  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    if (newPassword.length < 8) {
      setPasswordError("Use at least 8 characters for your new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    passwordMutation.mutate({ currentPassword, newPassword });
  }
  function submitVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    verificationMutation.mutate({
      fullName: String(form.get("fullName") ?? "").trim(),
      dateOfBirth: String(form.get("dateOfBirth") ?? ""),
      idNumber: String(form.get("idNumber") ?? "").trim(),
    });
  }

  const phone = user?.phone ?? "";
  const isProfileDirty =
    profileName !== (user?.fullName ?? "") ||
    profileEmail !== (user?.email ?? "");
  const editingAddress = editing ? fullAddress(editing.address) : null;

  return (
    <div className="space-y-6 pb-8">
      <AccountNav active={activeSection} />

      {activeSection === "profile" && (
        <WithAside
          aside={
            <InfoCard title="Your account">
              <InfoLine icon={Smartphone}>
                Phone{" "}
                <strong className="text-foreground">{maskPhone(phone)}</strong>{" "}
                · verified
              </InfoLine>
              <InfoLine icon={ShieldCheck}>
                Wallet tier{" "}
                <strong className="text-foreground">
                  {user?.kycTier ?? 0}
                </strong>
              </InfoLine>
              <InfoLine icon={Calendar}>
                Change of phone number is not available in this demo.
              </InfoLine>
            </InfoCard>
          }
        >
          <div className="space-y-6">
            <section
              aria-labelledby="profile-heading"
              className="rounded-lg border border-border bg-card p-5 sm:p-7"
            >
              <h2 id="profile-heading" className="text-lg font-semibold">
                Personal details
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage the details used for your orders and account.
              </p>
              <form
                onSubmit={submitProfile}
                className="mt-5 grid gap-4 sm:grid-cols-2"
              >
                <Field label="Full name">
                  <Input
                    required
                    name="fullName"
                    value={profileName}
                    onChange={(event) => setProfileName(event.target.value)}
                  />
                </Field>
                <Field label="Email">
                  <Input
                    type="email"
                    name="email"
                    value={profileEmail}
                    onChange={(event) => setProfileEmail(event.target.value)}
                  />
                </Field>
                <Field
                  label="Phone number"
                  className="sm:col-span-2"
                  hint="Phone changes require OTP and are not available in this demo."
                >
                  <Input value={phone} readOnly />
                </Field>
                {profileError && (
                  <p
                    role="alert"
                    className="text-sm text-destructive sm:col-span-2"
                  >
                    {profileError}
                  </p>
                )}
                <div className="sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={!isProfileDirty || profileMutation.isPending}
                  >
                    {profileMutation.isPending ? "Saving…" : "Save profile"}
                  </Button>
                </div>
              </form>
            </section>
            <section
              aria-labelledby="password-heading"
              className="rounded-lg border border-border bg-card p-5 sm:p-7"
            >
              <h2 id="password-heading" className="text-lg font-semibold">
                Change password
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Use your current password to set a new one.
              </p>
              <form
                onSubmit={submitPassword}
                className="mt-5 max-w-md space-y-4"
              >
                <Field label="Current password">
                  <Input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </Field>
                <div className="space-y-1.5">
                  <Field label="New password">
                    <Input
                      required
                      minLength={8}
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </Field>
                  <PasswordStrength value={newPassword} />
                </div>
                <Field label="Confirm new password">
                  <Input
                    required
                    minLength={8}
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </Field>
                {passwordError && (
                  <p role="alert" className="text-sm text-destructive">
                    {passwordError}
                  </p>
                )}
                {/* Secondary style: "Save profile" is the primary action of this tab. */}
                <Button
                  type="submit"
                  className="border border-border bg-transparent text-foreground hover:bg-muted"
                  disabled={passwordMutation.isPending}
                >
                  {passwordMutation.isPending ? "Updating…" : "Update password"}
                </Button>
              </form>
            </section>
          </div>
        </WithAside>
      )}

      {activeSection === "addresses" && (
        <section aria-labelledby="addresses-heading" className="space-y-4">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="addresses-heading" className="text-lg font-semibold">
                Saved addresses
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose where your orders should be delivered.
              </p>
            </div>
            <Button
              onClick={() => {
                setEditing(null);
                setAddressError("");
                setAddressDialogOpen(true);
              }}
            >
              Add address
            </Button>
          </header>
          {addresses.isPending ? (
            <div
              role="status"
              aria-label="Loading addresses"
              className="space-y-3"
            >
              {[1, 2].map((row) => (
                <div key={row} className="h-24 rounded-xl skeleton" />
              ))}
            </div>
          ) : addresses.isError ? (
            <ErrorState retry={() => void addresses.refetch()} />
          ) : addresses.data.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {addresses.data.map((address) => (
                <article
                  key={address.id}
                  className="rounded-lg border border-border bg-card p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{address.recipient}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {address.phone}
                      </p>
                    </div>
                    {address.isDefault && (
                      <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-sm leading-6">{address.address}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      className="min-h-10 bg-transparent px-3 text-primary hover:bg-muted"
                      onClick={() => {
                        setEditing(address);
                        setAddressError("");
                        setAddressDialogOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    {!address.isDefault && (
                      <Button
                        className="min-h-10 bg-transparent px-3 text-primary hover:bg-muted"
                        disabled={addressMutation.isPending}
                        onClick={() =>
                          addressMutation.mutate({
                            id: address.id,
                            method: "PUT",
                            body: { isDefault: true },
                          })
                        }
                      >
                        Set as default
                      </Button>
                    )}
                    <Button
                      className="min-h-10 bg-transparent px-3 text-destructive hover:bg-muted"
                      onClick={() => setDeleting(address)}
                    >
                      Delete
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <Illustration name="empty-addresses" size="sm" className="mb-3" />
              <h3 className="font-semibold">No saved addresses</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Add a delivery address to speed up checkout.
              </p>
              <Button
                className="mt-4"
                onClick={() => setAddressDialogOpen(true)}
              >
                Add your first address
              </Button>
            </div>
          )}
          {addresses.data?.length ? (
            <p className="flex items-start gap-3 rounded-lg bg-muted/60 p-4 text-sm text-muted-foreground">
              <MapPin
                size={18}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-primary"
              />
              Your default address is pre-selected at checkout. Add a second
              address for gifts.
            </p>
          ) : null}
          {addressError && (
            <p role="alert" className="text-sm text-destructive">
              {addressError}
            </p>
          )}
        </section>
      )}

      {activeSection === "verification" && (
        <WithAside
          aside={
            <InfoCard title="Verification tiers">
              <div className="flex items-start gap-3">
                <Check
                  size={18}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-success"
                />
                <div className="text-muted-foreground">
                  <p className="font-medium text-foreground">
                    Tier 1{user?.kycTier ? " (you)" : ""}
                  </p>
                  {wallet.data ? (
                    <p>
                      Hold up to{" "}
                      <Money amount={wallet.data.limits.maxBalance} />
                      , send{" "}
                      <Money amount={wallet.data.limits.perTransaction} /> at
                      once, <Money amount={wallet.data.limits.monthlyOutflow} />{" "}
                      a month.
                    </p>
                  ) : (
                    <p>Opens your wallet and sets your account limits.</p>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Lock
                  size={18}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-muted-foreground"
                />
                <div className="text-muted-foreground">
                  <p className="font-medium text-foreground">Tier 2</p>
                  <p>
                    Higher limits, available after an ID check (coming in a
                    later release).
                  </p>
                </div>
              </div>
            </InfoCard>
          }
        >
          <section
            aria-labelledby="verification-heading"
            className="rounded-lg border border-border bg-card p-5 sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-primary">
                  Tier {user?.kycTier ?? 0}
                </p>
                <h2
                  id="verification-heading"
                  className="mt-1 text-lg font-semibold"
                >
                  Verification and limits
                </h2>
              </div>
              {user?.kycTier ? (
                <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
                  Verified
                </span>
              ) : (
                <span className="rounded-full bg-muted px-3 py-1 text-sm">
                  Not verified
                </span>
              )}
            </div>
            {user?.kycTier ? (
              <>
                {wallet.isPending ? (
                  <p
                    role="status"
                    className="mt-5 text-sm text-muted-foreground"
                  >
                    Loading wallet limits…
                  </p>
                ) : wallet.data ? (
                  <dl className="mt-5 grid gap-3 sm:grid-cols-3">
                    {[
                      ["Maximum balance", wallet.data.limits.maxBalance],
                      ["Per transaction", wallet.data.limits.perTransaction],
                      ["Monthly outflow", wallet.data.limits.monthlyOutflow],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-muted/60 p-4">
                        <dt className="text-xs text-muted-foreground">
                          {label}
                        </dt>
                        <dd className="mt-1 font-semibold">
                          <Money amount={value} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Wallet limits are unavailable right now.
                  </p>
                )}
                {wallet.data && (
                  <div className="mt-5">
                    <p className="text-sm">
                      <Money amount={wallet.data.limits.monthlyOutflowUsed} />{" "}
                      of <Money amount={wallet.data.limits.monthlyOutflow} />{" "}
                      used this month
                    </p>
                    <Meter
                      className="mt-2"
                      label="Monthly outflow used"
                      valueText={`${wallet.data.limits.monthlyOutflowUsed} of ${wallet.data.limits.monthlyOutflow} used`}
                      value={
                        new Big(wallet.data.limits.monthlyOutflow).gt(0)
                          ? new Big(wallet.data.limits.monthlyOutflowUsed)
                              .div(wallet.data.limits.monthlyOutflow)
                              .times(100)
                              .toNumber()
                          : 0
                      }
                    />
                  </div>
                )}
              </>
            ) : (
              <form
                onSubmit={submitVerification}
                className="mt-5 max-w-md space-y-4"
              >
                <p className="text-sm text-muted-foreground">
                  Tier 1 verification opens your wallet and raises your account
                  limits.
                </p>
                {[
                  ["fullName", "Full name", "text"],
                  ["dateOfBirth", "Date of birth", "date"],
                  ["idNumber", "ID number", "text"],
                ].map(([name, label, type]) => (
                  <Field key={name} label={label} required>
                    <Input
                      required
                      type={type}
                      name={name}
                      defaultValue={
                        name === "fullName" ? user?.fullName : undefined
                      }
                    />
                  </Field>
                ))}
                <Button type="submit" disabled={verificationMutation.isPending}>
                  {verificationMutation.isPending
                    ? "Submitting…"
                    : "Verify identity"}
                </Button>
                {verificationMutation.error && (
                  <p role="alert" className="text-sm text-destructive">
                    {verificationMutation.error.message}
                  </p>
                )}
              </form>
            )}
          </section>
        </WithAside>
      )}

      <Dialog
        open={addressDialogOpen}
        onOpenChange={(open) => {
          setAddressDialogOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogTitle>
            {editing ? "Edit address" : "Add delivery address"}
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            Enter the recipient and delivery location details.
          </DialogDescription>
          <form
            key={editing?.id ?? "new-address"}
            onSubmit={submitAddress}
            className="mt-5 space-y-3"
          >
            {[
              ["recipient", "Recipient name", editing?.recipient ?? ""],
              ["phone", "Phone number", editing?.phone ?? phone],
              ["street", "Street address", editingAddress?.street ?? ""],
              ["ward", "Ward", editingAddress?.ward ?? ""],
              ["district", "District", editingAddress?.district ?? ""],
              ["province", "Province / city", editingAddress?.province ?? ""],
            ].map(([name, label, value]) => (
              <Field key={name} label={label}>
                <Input required name={name} defaultValue={value} />
              </Field>
            ))}
            <Checkbox
              name="isDefault"
              defaultChecked={editing?.isDefault ?? !addresses.data?.length}
              label="Set as default address"
            />
            {addressError && (
              <p role="alert" className="text-sm text-destructive">
                {addressError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button
                type="button"
                className="border border-border bg-transparent text-foreground"
                onClick={() => setAddressDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addressMutation.isPending}>
                {addressMutation.isPending
                  ? "Saving…"
                  : editing
                    ? "Save address"
                    : "Add address"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Delete ${deleting?.recipient ?? "address"}?`}
        description="This removes the saved delivery address. You can add it again later."
        onConfirm={() => {
          if (deleting)
            addressMutation.mutate({
              id: deleting.id,
              method: "DELETE",
              body: {},
            });
          setDeleting(null);
        }}
      />
    </div>
  );
}
