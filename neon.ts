import { defineConfig } from '@neon/config/v1';

export default defineConfig({
  auth: true,
  dataApi: true,
  // Branches made for trying things out remove themselves.
  branch: (branch) => (branch.isDefault || branch.exists ? {} : { ttl: '7d' }),
});
