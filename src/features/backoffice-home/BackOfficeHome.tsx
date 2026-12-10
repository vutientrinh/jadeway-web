import { lazy, Suspense } from "react";
import { RouteFallback } from "../../components/RouteFallback";
import { primaryRole } from "../../app/backOfficeRoles";
import { useAuth } from "../banking/AuthContext";

const AdminHome = lazy(() => import("./AdminHome"));
const FinanceHome = lazy(() => import("./FinanceHome"));
const SupportHome = lazy(() => import("./SupportHome"));

/** `/admin`: the home that belongs to the signed-in role. */
export default function BackOfficeHome() {
  const { user } = useAuth();
  const role = primaryRole(user?.roles);
  return (
    <Suspense fallback={<RouteFallback />}>
      {role === "FINANCE" ? (
        <FinanceHome />
      ) : role === "SUPPORT" ? (
        <SupportHome />
      ) : (
        <AdminHome />
      )}
    </Suspense>
  );
}
