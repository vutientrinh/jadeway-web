import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Page } from "../../components/layout/Page";
import { Illustration } from "../../components/brand/Illustration";
import { pageTitle } from "../../config/brand";
import { NotFoundShortcuts } from "../storefront/components/InfoCards";

function useTitle(title: string) {
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);
}

function DemoNote() {
  return (
    <p className="mt-2 inline-block rounded-sm bg-muted px-2 py-1 text-xs text-muted-foreground">
      Demo content
    </p>
  );
}

const helpSections = [
  {
    id: "buyer-protection",
    title: "Buyer protection",
    body: "When you pay, Jadeway holds the money. The seller is paid only after you confirm that the order arrived as described, or automatically 7 days after delivery if you do nothing. If something is wrong, open a return before you confirm and we keep holding the money until it is settled.",
  },
  {
    id: "returns",
    title: "Returns & refunds",
    body: "You can ask for a return within 7 days of delivery. Refunds go back to your Jadeway wallet as soon as the seller accepts the return or we decide the case.",
  },
  {
    id: "payments",
    title: "Payments & wallet",
    body: "Pay with your wallet balance or a bank transfer. Top up from a linked bank. Your balance is hidden on screen until you tap the eye icon.",
  },
  {
    id: "contact",
    title: "Contact",
    body: "This is a demo. No real support desk is connected.",
  },
];

export function HelpPage() {
  useTitle("Help");
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  return (
    <Page width="narrow" className="py-8">
      <h1 className="text-h1 font-bold tracking-[-0.015em]">Help</h1>
      <DemoNote />
      {helpSections.map((s) => (
        <section key={s.id} id={s.id} className="mt-8 scroll-mt-24">
          <h2 className="text-xl font-semibold">{s.title}</h2>
          <p className="mt-2 text-muted-foreground">{s.body}</p>
        </section>
      ))}
    </Page>
  );
}

function LegalPage({ title, body }: { title: string; body: string }) {
  useTitle(title);
  return (
    <Page width="narrow" className="py-8">
      <h1 className="text-h1 font-bold tracking-[-0.015em]">{title}</h1>
      <DemoNote />
      <p className="mt-6 text-muted-foreground">{body}</p>
    </Page>
  );
}

export const TermsPage = () => (
  <LegalPage
    title="Terms"
    body="Jadeway is a demo marketplace. No real money moves, no real goods are shipped, and demo data is reset regularly. By using it you agree to treat it as a learning environment only."
  />
);

export const PrivacyPage = () => (
  <LegalPage
    title="Privacy"
    body="Jadeway is a demo marketplace. Do not enter real personal or payment details. Demo data is stored only to show how the product works and is reset regularly."
  />
);

export function ShopperNotFound() {
  useTitle("Page not found");
  return (
    <Page width="narrow" className="py-12 text-center">
      <Illustration name="error-not-found" size="lg" />
      <h1 className="text-h1 font-bold tracking-[-0.015em]">Page not found</h1>
      <p className="mt-2 text-muted-foreground">
        The page you requested could not be found.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex min-h-11 items-center rounded-sm bg-primary px-4 text-primary-foreground"
      >
        Back to shop
      </Link>
      <NotFoundShortcuts />
    </Page>
  );
}
