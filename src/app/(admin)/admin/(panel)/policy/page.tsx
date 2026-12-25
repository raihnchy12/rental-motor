import { auth } from "@/auth";
import { redirect } from "next/navigation";
import {
  getAllLatestPolicies,
  getAllPolicyVersions,
  getPolicyTargets,
} from "@/server/queries/policy";
import { PolicyForm } from "@/components/admin/PolicyForm";

export default async function AdminPolicyPage() {
  const session = await auth();

  if (session?.user.role !== "OWNER") {
    redirect("/admin/dashboard");
  }

  const [latestPolicies, allPolicies, { types, units }] = await Promise.all([
    getAllLatestPolicies(),
    getAllPolicyVersions(),
    getPolicyTargets(),
  ]);

  return (
    <PolicyForm
      latestPolicies={latestPolicies}
      allPolicies={allPolicies}
      types={types}
      units={units}
    />
  );
}
