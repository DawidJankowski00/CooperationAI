#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createCoopMcpServer } from './server.js';

// `coop-mcp [--project <folder>]`: the MCP server over stdio, as agents' MCP configs start it.
const at = process.argv.indexOf('--project');
const project = at >= 0 ? process.argv[at + 1] : undefined;
const server = createCoopMcpServer({ cwd: process.cwd(), ...(project ? { project } : {}) });
await server.connect(new StdioServerTransport());
