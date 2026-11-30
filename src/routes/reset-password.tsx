import { createFileRoute } from "@tanstack/react-router";
import { PasswordResetPage, passwordResetHead } from "@/components/password-reset-page";

// Legacy address: links already e-mailed before /redefinir-senha keep working.
export const Route = createFileRoute("/reset-password")({
  head: passwordResetHead,
  component: PasswordResetPage,
});
