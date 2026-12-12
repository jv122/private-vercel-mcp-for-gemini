import { NextRequest, NextResponse } from 'next/server';

const VERCEL_API = 'https://api.vercel.com';

const TOOLS = [
  {
    name: 'list_projects',
    description: 'List all Vercel projects on your account.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'list_deployments',
    description: 'List recent Vercel deployments, optionally filtered by project ID or name.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          description: 'Optional Vercel project ID or project name (e.g., credence)',
        },
        limit: {
          type: 'number',
          description: 'Number of deployments to return (default 5)',
        },
      },
    },
  },
  {
    name: 'get_deployment_logs',
    description: 'Fetch build logs and status events for a specific Vercel deployment ID.',
    inputSchema: {
      type: 'object',
      properties: {
        deploymentId: {
          type: 'string',
          description: 'The deployment ID (e.g., dpl_...)',
        },
      },
      required: ['deploymentId'],
    },
  },
];

async function vercelFetch(path: string) {
  const token = process.env.MY_VERCEL_TOKEN;
  if (!token) throw new Error('VERCEL_TOKEN environment variable is missing.');

  const res = await fetch(`${VERCEL_API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Vercel API error (${res.status}): ${errText}`);
  }
  return res.json();
}

async function executeTool(name: string, args: Record<string, unknown>) {
  if (name === 'list_projects') {
    const data = await vercelFetch('/v9/projects?limit=20');
    return (data.projects || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      framework: p.framework,
      updatedAt: new Date(p.updatedAt).toISOString(),
      latestDeployment: p.latestDeployments?.[0]?.url || null,
    }));
  }

  if (name === 'list_deployments') {
    const limit = typeof args.limit === 'number' ? args.limit : 5;
    const query = new URLSearchParams({ limit: String(limit) });
    if (typeof args.projectId === 'string' && args.projectId.trim()) {
      query.set('projectId', args.projectId.trim());
    }
    const data = await vercelFetch(`/v6/deployments?${query.toString()}`);
    return (data.deployments || []).map((d: any) => ({
      uid: d.uid,
      name: d.name,
      url: d.url,
      state: d.state,
      target: d.target || 'preview',
      created: new Date(d.created).toISOString(),
      commitMessage: d.meta?.githubCommitMessage || null,
    }));
  }

  if (name === 'get_deployment_logs') {
    const id = String(args.deploymentId || '').trim();
    if (!id) throw new Error('deploymentId is required.');
    const events = await vercelFetch(`/v3/deployments/${id}/events?limit=100`);
    return (Array.isArray(events) ? events : [])
      .map((e: any) => e.payload?.text || e.text)
      .filter(Boolean)
      .join('\n');
  }

  throw new Error(`Unknown tool: ${name}`);
}

function isAuthorized(req: NextRequest): boolean {
  const expectedSecret = process.env.MCP_SECRET;
  if (!expectedSecret) return true;
  const querySecret = req.nextUrl.searchParams.get('secret');
  return querySecret === expectedSecret;
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400 }
    );
  }

  const { id, method, params } = body;

  // Notifications (like notifications/initialized) expect 202 Accepted with no body
  if (id === undefined || id === null) {
    return new NextResponse(null, { status: 202 });
  }

  if (method === 'initialize') {
    return NextResponse.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'vercel-mcp-bridge', version: '1.0.0' },
      },
    });
  }

  if (method === 'ping') {
    return NextResponse.json({ jsonrpc: '2.0', id, result: {} });
  }

  if (method === 'tools/list') {
    return NextResponse.json({
      jsonrpc: '2.0',
      id,
      result: { tools: TOOLS },
    });
  }

  if (method === 'tools/call') {
    try {
      const output = await executeTool(params?.name, params?.arguments || {});
      return NextResponse.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: typeof output === 'string' ? output : JSON.stringify(output, null, 2),
            },
          ],
        },
      });
    } catch (err: any) {
      return NextResponse.json({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err?.message || 'Tool execution failed' }],
        },
      });
    }
  }

  return NextResponse.json({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

export async function GET() {
  return NextResponse.json({ status: 'ok', service: 'vercel-mcp-bridge' });
      }
      
