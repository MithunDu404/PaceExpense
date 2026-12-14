// `npm run agent:build` makes this file; Vercel runs it before it reads this one.
import { handler } from '../server/build/mcp.js';

export default { fetch: handler };
