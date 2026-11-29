#!/usr/bin/env node
import { runStdioMcpServer } from './server.js';

// `coop-mcp [--project <folder>]`: the MCP server over stdio, as agents' MCP configs start it.
const at = process.argv.indexOf('--project');
const project = at >= 0 ? process.argv[at + 1] : undefined;
await runStdioMcpServer({ cwd: process.cwd(), ...(project ? { project } : {}) });
