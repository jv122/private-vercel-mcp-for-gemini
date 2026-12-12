import { NextRequest, NextResponse } from 'next/server';

const VERCEL_API = 'https://api.vercel.com';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, mcp-session-id, mcp-protocol-version',
};

const TOOLS = [
  {
    name: 'list_projects',
    description: 'List all Vercel projects on your account.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_project',
    description: 'Get full details, domains, and configuration for a specific Vercel project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectIdOrName: { type: 'string', description: 'Project ID or name (e.g., getnullvault)' },
      },
      required: ['projectIdOrName'],
    },
  },
  {
    name: 'create_project',
    description: 'Create a new Vercel project, optionally linked to a GitHub repository.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'New Vercel project name (lowercase, hyphens allowed)' },
        framework: {
          type: 'string',
          description: 'Optional framework preset (e.g., nextjs, vite, static, null)',
        },
        githubRepo: {
          type: 'string',
          description: 'Optional GitHub repo in owner/repo format (e.g., jv122/my-repo)',
        },
        rootDirectory: {
          type: 'string',
          description: 'Optional subdirectory inside the repo (e.g., apps/web)',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'delete_project',
    description: 'Permanently delete a Vercel project by ID or name.',
    inputSchema: {
      type: 'object',
      properties: {
        projectIdOrName: { type: 'string', description: 'Project ID or name to delete' },
      },
      required: ['projectIdOrName'],
    },
  },
  {
    name: 'list_deployments',
    description: 'List recent Vercel deployments, optionally filtered by project ID or name.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID or name' },
        limit: { type: 'number', description: 'Number of deployments to return (default 5)' },
      },
    },
  },
  {
    name: 'trigger_deploy',
    description: 'Trigger a new deployment from a GitHub branch or redeploy an existing deployment.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name in Vercel' },
        githubRepo: {
          type: 'string',
          description: 'GitHub repo in owner/repo format (e.g., jv122/my-repo)',
        },
        branch: { type: 'string', description: 'Git branch to deploy (default: main)' },
        target: {
          type: 'string',
          description: 'Deployment target: "production" or "preview" (default: production)',
        },
      },
      required: ['name', 'githubRepo'],
    },
  },
  {
    name: 'redeploy_existing',
    description: 'Redeploy a specific previous deployment ID without new commits.',
    inputSchema: {
      type: 'object',
      properties: {
        deploymentId: { type: 'string', description: 'Existing deployment ID (dpl_...)' },
        name: { type: 'string', description: 'Project name' },
        target: { type: 'string', description: '"production" or "preview" (default: production)' },
      },
      required: ['deploymentId', 'name'],
    },
  },
  {
    name: 'get_deployment_logs',
    description: 'Fetch build logs and status events for a specific Vercel deployment ID.',
    inputSchema: {
      type: 'object',
      properties: {
        deploymentId: { type: 'string', description: 'The deployment ID (e.g., dpl_...)' },
      },
      required: ['deploymentId'],
    },
  },
  {
    name: 'list_env_vars',
    description: 'List environment variable keys and targets for a Vercel project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectIdOrName: { type: 'string', description: 'Project ID or name' },
      },
      required: ['projectIdOrName'],
    },
  },
  {
    name: 'set_env_var',
    description: 'Create or upsert an encrypted environment variable on a Vercel project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectIdOrName: { type: 'string', description: 'Project ID or name' },
        key: { type: 'string', description: 'Environment variable name (e.g., DATABASE_URL)' },
        value: { type: 'string', description: 'Environment variable value' },
        targets: {
          type: 'array',
          items: { type: 'string' },
          description: 'Environments: ["production", "preview", "development"]',
        },
      },
      required: ['projectIdOrName', 'key', 'value'],
    },
  },
  {
    name: 'add_domain',
    description: 'Attach a custom domain (e.g., krishnaelectronics.in) to a Vercel project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectIdOrName: { type: 'string', description: 'Project ID or name' },
        domain: { type: 'string', description: 'Domain name to add (e.g., example.com)' },
      },
      required: ['projectIdOrName', 'domain'],
    },
  },
];

async function vercelFetch(path: string, options: RequestInit = {}) {
  const token = process.env.MY_VERCEL_TOKEN || process.env.VERCEL_TOKEN;
  if (!token) throw new Error('MY_VERCEL_TOKEN environment variable is missing.');

  const res = await fetch(`${VERCEL_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (res.status === 204) return { success: true };

  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new Error(`Vercel API error (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function executeTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'list_projects': {
      const data = await vercelFetch('/v9/projects?limit=50');
      return (data.projects || []).map((p: any) => ({
        id: p.id,
        name: p.name,
        framework: p.framework,
        repo: p.link ? `${p.link.org}/${p.link.repo}` : null,
        updatedAt: new Date(p.updatedAt).toISOString(),
        latestDeployment: p.latestDeployments?.[0]?.url || null,
      }));
    }

    case 'get_project': {
      const id = encodeURIComponent(String(args.projectIdOrName));
      const p = await vercelFetch(`/v9/projects/${id}`);
      return {
        id: p.id,
        name: p.name,
        framework: p.framework,
        nodeVersion: p.nodeVersion,
        rootDirectory: p.rootDirectory,
        link: p.link || null,
        targets: p.targets || null,
      };
    }

    case 'create_project': {
      const payload: Record<string, any> = {
        name: String(args.name).trim(),
      };
      if (args.framework) payload.framework = args.framework;
      if (args.rootDirectory) payload.rootDirectory = args.rootDirectory;
      if (typeof args.githubRepo === 'string' && args.githubRepo.includes('/')) {
        payload.gitRepository = {
          type: 'github',
          repo: args.githubRepo.trim(),
        };
      }
      const created = await vercelFetch('/v10/projects', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        id: created.id,
        name: created.name,
        framework: created.framework,
        linkedRepo: created.link || null,
      };
    }

    case 'delete_project': {
      const id = encodeURIComponent(String(args.projectIdOrName));
      await vercelFetch(`/v9/projects/${id}`, { method: 'DELETE' });
      return { deleted: true, project: args.projectIdOrName };
    }

    case 'list_deployments': {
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

    case 'trigger_deploy': {
      const repo = String(args.githubRepo).trim();
      const [org, repoName] = repo.split('/');
      if (!org || !repoName) {
        throw new Error('githubRepo must be in "owner/repo" format (e.g., jv122/my-repo).');
      }
      const payload = {
        name: String(args.name).trim(),
        target: args.target === 'preview' ? undefined : 'production',
        gitSource: {
          type: 'github',
          org,
          repo: repoName,
          ref: typeof args.branch === 'string' && args.branch.trim() ? args.branch.trim() : 'main',
        },
      };
      const dep = await vercelFetch('/v13/deployments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        id: dep.id,
        url: dep.url,
        status: dep.readyState || dep.status,
        inspectorUrl: dep.inspectorUrl,
      };
    }

    case 'redeploy_existing': {
      const payload = {
        name: String(args.name).trim(),
        deploymentId: String(args.deploymentId).trim(),
        target: args.target === 'preview' ? undefined : 'production',
      };
      const dep = await vercelFetch('/v13/deployments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        id: dep.id,
        url: dep.url,
        status: dep.readyState || dep.status,
      };
    }

    case 'get_deployment_logs': {
      const id = String(args.deploymentId || '').trim();
      const events = await vercelFetch(`/v3/deployments/${id}/events?limit=150`);
      return (Array.isArray(events) ? events : [])
        .map((e: any) => e.payload?.text || e.text)
        .filter(Boolean)
        .join('\n');
    }

    case 'list_env_vars': {
      const id = encodeURIComponent(String(args.projectIdOrName));
      const data = await vercelFetch(`/v9/projects/${id}/env`);
      return (data.envs || []).map((e: any) => ({
        id: e.id,
        key: e.key,
        target: e.target,
        type: e.type,
        updatedAt: e.updatedAt ? new Date(e.updatedAt).toISOString() : null,
      }));
    }

    case 'set_env_var': {
      const id = encodeURIComponent(String(args.projectIdOrName));
      const targets =
        Array.isArray(args.targets) && args.targets.length > 0
          ? args.targets
          : ['production', 'preview', 'development'];
      const res = await vercelFetch(`/v10/projects/${id}/env?upsert=true`, {
        method: 'POST',
        body: JSON.stringify({
          key: String(args.key).trim(),
          value: String(args.value),
          type: 'encrypted',
          target: targets,
        }),
      });
      return { saved: true, key: args.key, targets, id: res.created?.id || res.id };
    }

    case 'add_domain': {
      const id = encodeURIComponent(String(args.projectIdOrName));
      const res = await vercelFetch(`/v10/projects/${id}/domains`, {
        method: 'POST',
        body: JSON.stringify({ name: String(args.domain).trim() }),
      });
      return {
        name: res.name,
        verified: res.verified,
        verification: res.verification || null,
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function isAuthorized(req: NextRequest): boolean {
  const expectedSecret = process.env.MCP_SECRET;
  if (!expectedSecret) return true;
  const querySecret = req.nextUrl.searchParams.get('secret');
  return querySecret === expectedSecret;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function DELETE() {
  return new NextResponse(null, { status: 200, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    { status: 'ok', service: 'vercel-mcp-bridge', toolsCount: TOOLS.length },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: CORS_HEADERS });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const { id, method, params } = body;

  if (id === undefined || id === null) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  if (method === 'initialize') {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'vercel-mcp-bridge', version: '2.0.0' },
        },
      },
      { headers: CORS_HEADERS }
    );
  }

  if (method === 'ping') {
    return NextResponse.json({ jsonrpc: '2.0', id, result: {} }, { headers: CORS_HEADERS });
  }

  if (method === 'tools/list') {
    return NextResponse.json(
      { jsonrpc: '2.0', id, result: { tools: TOOLS } },
      { headers: CORS_HEADERS }
    );
  }

  if (method === 'tools/call') {
    try {
      const output = await executeTool(params?.name, params?.arguments || {});
      return NextResponse.json(
        {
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
        },
        { headers: CORS_HEADERS }
      );
    } catch (err: any) {
      return NextResponse.json(
        {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err?.message || 'Tool execution failed' }],
          },
        },
        { headers: CORS_HEADERS }
      );
    }
  }

  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    },
    { headers: CORS_HEADERS }
  );
}
