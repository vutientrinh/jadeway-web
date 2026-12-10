import { Link } from "react-router-dom";
import { Illustration } from "../components/brand/Illustration";
import { Button } from "../components/ui/button";
import { ROLE_META, type StaffRole } from "./backOfficeRoles";

/**
 * Shown in place of a back-office page the signed-in role may not open. The page itself is never
 * mounted, so no data request is made for it.
 */
export function Forbidden({ role }: { role?: StaffRole }) {
  return (
    <section
      aria-labelledby="forbidden-title"
      className="mx-auto flex max-w-md flex-col items-center py-10 text-center"
    >
      <Illustration name="error-generic" size="md" className="mb-6" />
      <p className="text-sm font-semibold text-muted-foreground">Error 403</p>
      <h1 id="forbidden-title" className="mt-1 text-h2 font-semibold">
        You can't open this page
      </h1>
      <p className="mt-3 text-muted-foreground">
        {role
          ? `Your ${ROLE_META[role].label.toLowerCase()} role does not include this area. `
          : "Your account does not include this area. "}
        Ask an admin if you need access.
      </p>
      <Button asChild size="lg" className="mt-6">
        <Link to="/admin">Back to your home</Link>
      </Button>
    </section>
  );
}
