import { createFileRoute } from "@tanstack/react-router";
import { PasswordResetPage, passwordResetHead } from "@/components/password-reset-page";

export const Route = createFileRoute("/redefinir-senha")({
  head: passwordResetHead,
  component: PasswordResetPage,
});
