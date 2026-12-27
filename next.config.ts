import type { NextConfig } from 'next';

const config: NextConfig = {
  // The in-memory database loads its own files from node_modules.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  // Otherwise `next dev` writes an AGENTS.md file into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
