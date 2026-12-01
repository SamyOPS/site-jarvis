import { redirect } from "next/navigation";

/**
 * Ancienne adresse de l'espace administrateur, devenu /dashboard/admin (dans la console)
 * le 01/12/2026. La redirection garde valides les favoris et les liens deja envoyes.
 */
export default function DashboardPage() {
  redirect("/dashboard/admin");
}
