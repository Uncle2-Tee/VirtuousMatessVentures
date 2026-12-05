import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

if (process.env.VERCEL_ENV === "production") {
  const requiredVariables = [
    ["ADMIN_USERNAME", process.env.ADMIN_USERNAME?.trim()],
    ["ADMIN_PASSWORD", process.env.ADMIN_PASSWORD],
    ["ADMIN_SESSION_SECRET", process.env.ADMIN_SESSION_SECRET?.length >= 32],
    ["SALES_USERNAME", process.env.SALES_USERNAME?.trim()],
    ["SALES_PASSWORD", process.env.SALES_PASSWORD],
  ];
  const missingVariables = requiredVariables
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missingVariables.length > 0) {
    console.error(`Production deployment blocked: missing or invalid auth variables: ${missingVariables.join(", ")}.`);
    console.error("Set these in Vercel Project Settings > Environment Variables for the Production environment, then redeploy.");
    process.exit(1);
  }
}
