import { Suspense } from "react";

import { AdminWorkspace } from "../admin-workspace";

/*
  `Suspense` est requis : la liste lit son filtre et le compte ouvert dans l'URL
  (`?filtre=`, `?u=`) avec `useSearchParams`, que Next impose d'isoler.
*/
export default function AdminUsersPage() {
  return (
    <Suspense fallback={null}>
      <AdminWorkspace section="users" />
    </Suspense>
  );
}
