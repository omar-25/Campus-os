const { existsSync, readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

// Every workspace on disk, e.g. { dir: 'services/auth', name, declared }.
const workspaces = ['services', 'frontends', 'packages']
  .filter((group) => existsSync(join(__dirname, group)))
  .flatMap((group) =>
    readdirSync(join(__dirname, group)).map((folder) => `${group}/${folder}`),
  )
  .filter((dir) => existsSync(join(__dirname, dir, 'package.json')))
  .map((dir) => {
    const manifest = JSON.parse(
      readFileSync(join(__dirname, dir, 'package.json'), 'utf8'),
    );
    return {
      dir,
      name: manifest.name,
      declared: Object.keys({
        ...manifest.dependencies,
        ...manifest.devDependencies,
        ...manifest.peerDependencies,
        ...manifest.optionalDependencies,
      }),
    };
  });

const startsWithDir = (dir) => `^${dir.replace(/[.+]/g, '\\$&')}/`;

// Rule 5b. npm links our own packages/ into node_modules, and dependency-cruiser
// can't tell whether such a link was declared. So build one rule per workspace:
// it may only reach itself and the packages/ listed in its package.json.
const noUndeclaredWorkspacePackages = workspaces.map((workspace) => ({
  name: 'no-undeclared-workspace-packages',
  severity: 'error',
  comment:
    "This shared package is not in the workspace's own package.json. Add it " +
    'with: npm install <package> -w <workspace>',
  from: { path: startsWithDir(workspace.dir) },
  to: {
    path: '^packages/',
    pathNot: workspaces
      .filter(
        ({ dir, name }) =>
          dir === workspace.dir || workspace.declared.includes(name),
      )
      .map(({ dir }) => startsWithDir(dir)),
  },
}));

/**
 * Module boundaries for the monorepo. Run with: npm run check:boundaries
 *
 * Layout: services/<name>, frontends/<name>, packages/<name>.
 * The rules match folder names by pattern, so new workspaces are covered
 * automatically.
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    // ── Boundaries ─────────────────────────────────────────────────────────
    {
      // Rule 1. Services only talk over the network. `([^/]+)` captures the
      // importing service's folder, and `$1` allows imports within that folder.
      name: 'no-cross-service-imports',
      severity: 'error',
      comment:
        'A service may not import code from another service. Call it over ' +
        'HTTP/events, or move the shared code to packages/.',
      from: { path: '^services/([^/]+)/' },
      to: { path: '^services/', pathNot: '^services/$1/' },
    },
    {
      // Rule 2. Dependencies point towards packages/, never out of it.
      name: 'packages-stay-independent',
      severity: 'error',
      comment:
        'Shared packages may not import from services/ or frontends/. ' +
        'Move the code you need into packages/.',
      from: { path: '^packages/' },
      to: { path: '^(services|frontends)/' },
    },
    {
      // Rule 3. Same capture-group approach as rule 1: each microfrontend must
      // be able to build and deploy alone.
      name: 'no-cross-frontend-imports',
      severity: 'error',
      comment:
        'A frontend may not import code from another frontend. Move the ' +
        'shared code to packages/.',
      from: { path: '^frontends/([^/]+)/' },
      to: { path: '^frontends/', pathNot: '^frontends/$1/' },
    },
    {
      // Rule 4. Cycles can leave an import undefined at startup, which in
      // NestJS shows up as "can't resolve dependencies" errors.
      name: 'no-circular',
      severity: 'error',
      comment:
        'These files import each other in a circle. Move the shared part into ' +
        'a third file that both can import.',
      from: {},
      to: { circular: true },
    },
    {
      // Rule 5a. npm hoists packages to the root node_modules, so an undeclared
      // import can work by accident. Each file is checked against the
      // package.json of its own workspace (see combinedDependencies below).
      name: 'no-undeclared-packages',
      severity: 'error',
      comment:
        "This package is not in the workspace's own package.json. Add it with: " +
        'npm install <package> -w <workspace>',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    ...noUndeclaredWorkspacePackages,
    {
      // Rule 5c. Closes a gap in 5a and 5b: a path like ../../packages/x would use a
      // shared package's internals instead of its public entry point.
      name: 'no-relative-imports-into-packages',
      severity: 'error',
      comment:
        'Import a shared package by its name, not by a relative path, and ' +
        "declare it in this workspace's package.json.",
      from: { path: '^(services|frontends|packages)/([^/]+)/' },
      to: {
        path: '^packages/',
        pathNot: '^$1/$2/',
        dependencyTypes: ['local'],
      },
    },

    // ── Useful defaults ────────────────────────────────────────────────────
    // Left out as noise for NestJS: no-orphans, peer-deps-used,
    // optional-deps-used, no-duplicate-dep-types, and the deprecation rules.
    {
      // Backs up rule 5: an undeclared package that isn't hoisted either.
      name: 'not-to-unresolvable',
      severity: 'error',
      comment:
        'This import cannot be found. Fix the path, or add the package to the ' +
        "workspace's package.json and run npm install.",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      // devDependencies are missing in production installs. Tests and
      // type-only imports never run there, so they are allowed.
      name: 'not-to-dev-dep',
      severity: 'error',
      comment:
        'Production code may not use a devDependency. Move the package to ' +
        '"dependencies" in the workspace\'s package.json.',
      from: {
        path: '^(services|packages)/[^/]+/src/',
        pathNot: '[.](spec|test)[.][cm]?[jt]sx?$',
      },
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'not-to-spec',
      severity: 'error',
      comment: 'Test files may not be imported. Move shared code to a helper.',
      from: {},
      to: { path: '^(services|frontends|packages)/.+[.](spec|test)[.][cm]?[jt]sx?$' },
    },
  ],

  options: {
    // Don't analyse installed or built code. Use doNotFollow, not `exclude`:
    // excluding dist/ would also hide npm packages whose entry point is in a
    // dist/ folder, and rule 5 would miss them.
    doNotFollow: { path: ['node_modules', '(^|/)(dist|build|coverage|[.]next)/'] },

    // Also check `import type`, which TypeScript removes when compiling.
    tsPreCompilationDeps: true,

    // Check only the nearest package.json, not the root one as well.
    combinedDependencies: false,

    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
