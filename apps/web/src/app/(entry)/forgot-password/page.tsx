import type { Metadata } from "next";

import { ForgotPasswordForm } from "./forgot-password-form";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("passwordReset");
  return { title: `${t("forgotTitle")} · netrics` };
}

/**
 * Forgot password (spec "Forgot password and new password"): ask for a
 * reset link. Reachable signed out (the only way back in for someone who
 * lost the password) and signed in alike, as today; it reads nothing from
 * the API while it renders.
 */
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
