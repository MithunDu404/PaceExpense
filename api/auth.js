// Made by `npm run agent:build`, like the one in mcp.js.
import { signIn } from '../server/build/auth.js';

export default { fetch: signIn };
